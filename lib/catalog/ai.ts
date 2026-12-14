import type { DetectedImageType } from "@/lib/catalog/imageType";

export type AiProductSuggestion = {
  name: string | null;
  brand: string | null;
  description: string | null;
  tags: string[];
};

const MAX_AI_IMAGE_BYTES = 8 * 1024 * 1024;
const DEFAULT_MODEL = "gpt-4o-mini";
const DEFAULT_BASE_URL = "https://api.openai.com/v1";

function readConfig(): {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
} | null {
  const apiKey = process.env.CATALOG_AI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }

  const baseUrl = (
    process.env.CATALOG_AI_BASE_URL?.trim() || DEFAULT_BASE_URL
  ).replace(/\/+$/, "");
  const model = process.env.CATALOG_AI_MODEL?.trim() || DEFAULT_MODEL;
  const configuredTimeout = Number(process.env.CATALOG_AI_TIMEOUT_MS ?? "");
  const timeoutMs =
    Number.isFinite(configuredTimeout) && configuredTimeout >= 3000
      ? Math.min(configuredTimeout, 60_000)
      : 20_000;

  return { apiKey, baseUrl, model, timeoutMs };
}

/** Server-only feature detection. The key itself is never sent to a client. */
export function isCatalogAiConfigured(): boolean {
  return Boolean(process.env.CATALOG_AI_API_KEY?.trim());
}

function cleanString(
  value: unknown,
  maxLength: number,
  minimumLength = 0,
): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (cleaned.length < minimumLength || cleaned.length > maxLength) {
    return null;
  }
  return cleaned;
}

function cleanTags(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const tags: string[] = [];
  for (const item of value) {
    const tag = cleanString(item, 40, 2);
    if (tag && !tags.some((existing) => existing === tag.toLowerCase())) {
      tags.push(tag.toLowerCase());
    }
    if (tags.length >= 8) {
      break;
    }
  }
  return tags;
}

type AiChatResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
};

/**
 * Optional vision recognition for imported photos. The caller must treat a
 * null result as "use the filename instead" — basic importing never depends
 * on an AI provider being configured or reachable.
 */
export async function recognizeProductImage(
  image: Uint8Array,
  mime: DetectedImageType["mime"],
  hints: { fileName: string; categoryPath: string; archiveName: string },
): Promise<AiProductSuggestion | null> {
  const config = readConfig();
  if (!config || image.byteLength > MAX_AI_IMAGE_BYTES) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const encoded = Buffer.from(image).toString("base64");
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: config.model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You identify retail grocery products from a single photo for a Bangladesh grocery catalog. " +
              "Return JSON only with keys: name, brand, description, tags. " +
              "Use name only when the item is clearly recognizable; otherwise leave name empty. " +
              "Only state a brand when it is visibly readable. Do not guess brands, weights, prices, stock or ingredients. " +
              "description may be a short factual visual description (max 240 characters) and must be empty if uncertain. " +
              "tags must be 0-6 short lowercase catalog keywords that are clearly visible. " +
              "Never invent selling price, purchase cost, SKU or stock. Those are entered by an admin.",
          },
          {
            role: "user",
            content: [
              {
                type: "text",
                text:
                  `Archive: ${hints.archiveName}\n` +
                  `Folder/category: ${hints.categoryPath}\n` +
                  `Original filename: ${hints.fileName}\n` +
                  "Identify only what is visible in this photo.",
              },
              {
                type: "image_url",
                image_url: {
                  url: `data:${mime};base64,${encoded}`,
                  detail: "low",
                },
              },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      return null;
    }

    const payload = (await response.json()) as AiChatResponse;
    const content = payload.choices?.[0]?.message?.content;
    if (!content) {
      return null;
    }

    const raw = content.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }

    const record = parsed as Record<string, unknown>;
    return {
      name: cleanString(record.name, 160, 2),
      brand: cleanString(record.brand, 120),
      description: cleanString(record.description, 240),
      tags: cleanTags(record.tags),
    };
  } catch {
    // AI is optional and must never fail an import.
    return null;
  } finally {
    clearTimeout(timer);
  }
}
