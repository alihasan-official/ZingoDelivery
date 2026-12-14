import { gunzipSync } from "node:zlib";

import type { WebsiteImportAuthType } from "@/types/database";

import {
  assertPublicHostname,
  isSameSite,
  UnsafeUrlError,
} from "./urlSafety";

export type WebsiteFetcherOptions = {
  sourceUrl: string;
  userAgent?: string | null;
  auth: {
    type: WebsiteImportAuthType;
    username: string | null;
    headerName: string | null;
    secret: string | null;
  };
  respectRobots: boolean;
  delayMs: number;
  timeoutMs?: number;
};

export type FetchedText = {
  finalUrl: string;
  status: number;
  contentType: string;
  text: string;
};

export type FetchedBytes = {
  finalUrl: string;
  status: number;
  contentType: string;
  bytes: Uint8Array;
};

type RobotsRules = {
  rules: Array<{ allow: boolean; pattern: string }>;
  crawlDelayMs: number;
  sitemaps: string[];
};

type RobotsCacheEntry = {
  rules: RobotsRules | null;
  loadedAt: number;
};

export class WebsiteFetchError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "WebsiteFetchError";
    this.status = status;
  }
}

// A realistic browser UA: many shops serve bot UAs a challenge/empty
// shell page, which previously produced zero-product scans. Admins can
// still set a custom user agent per source.
const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 5;
const ROBOTS_TTL_MS = 10 * 60 * 1000;
const MAX_ROBOTS_BYTES = 512 * 1024;

function cleanHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function buildAuthHeader(
  auth: WebsiteFetcherOptions["auth"],
): string | null {
  if (auth.type === "none" || !auth.secret) {
    return null;
  }

  if (auth.type === "basic") {
    const username = auth.username ?? "";
    const encoded = Buffer.from(`${username}:${auth.secret}`, "utf8").toString(
      "base64",
    );
    return `Basic ${encoded}`;
  }

  if (auth.type === "bearer") {
    return `Bearer ${cleanHeaderValue(auth.secret)}`;
  }

  if (auth.type === "header") {
    const name = (auth.headerName ?? "").trim();
    if (!/^[A-Za-z0-9-]{1,64}$/.test(name)) {
      return null;
    }
    return `${name}: ${cleanHeaderValue(auth.secret)}`;
  }

  return null;
}

function compileRobotsPattern(pattern: string): RegExp | null {
  const trimmed = pattern.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const anchored = trimmed.endsWith("$");
  const body = anchored ? trimmed.slice(0, -1) : trimmed;
  const escaped = body
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");

  try {
    return new RegExp(`^${escaped}${anchored ? "$" : ""}`);
  } catch {
    return null;
  }
}

function parseRobots(text: string, userAgentToken: string): RobotsRules {
  const groups: Array<{
    agents: string[];
    rules: Array<{ allow: boolean; pattern: string }>;
    crawlDelayMs: number;
  }> = [];

  let current: (typeof groups)[number] | null = null;
  let lastWasUserAgent = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) {
      continue;
    }

    const separator = line.indexOf(":");
    if (separator === -1) {
      continue;
    }

    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();

    if (key === "user-agent") {
      if (!lastWasUserAgent) {
        current = { agents: [], rules: [], crawlDelayMs: 0 };
        groups.push(current);
      }
      if (current) {
        current.agents.push(value.toLowerCase());
      }
      lastWasUserAgent = true;
      continue;
    }

    lastWasUserAgent = false;
    if (!current) {
      continue;
    }

    if (key === "disallow" || key === "allow") {
      if (value) {
        current.rules.push({ allow: key === "allow", pattern: value });
      }
    } else if (key === "crawl-delay") {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds > 0) {
        current.crawlDelayMs = Math.min(5_000, Math.round(seconds * 1000));
      }
    }
  }

  const token = userAgentToken.toLowerCase();
  let bestMatchLength = -1;
  let selected: (typeof groups)[number] | null = null;

  for (const group of groups) {
    for (const agent of group.agents) {
      if (agent === "*") {
        if (bestMatchLength < 0) {
          bestMatchLength = 0;
          selected = group;
        }
        continue;
      }
      if (token.includes(agent) && agent.length > bestMatchLength) {
        bestMatchLength = agent.length;
        selected = group;
      }
    }
  }

  const rules: RobotsRules["rules"] = [];
  for (const group of groups) {
    if (group !== selected && !group.agents.includes("*")) {
      continue;
    }
    for (const rule of group.rules) {
      rules.push(rule);
    }
  }

  const sitemaps: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const match = /^\s*sitemap:\s*(\S+)/i.exec(rawLine);
    if (match) {
      sitemaps.push(match[1]);
    }
  }

  return {
    rules,
    crawlDelayMs: selected?.crawlDelayMs ?? 0,
    sitemaps,
  };
}

function isAllowedByRobots(rules: RobotsRules, target: URL): boolean {
  const path = `${target.pathname}${target.search}`;
  let bestLength = -1;
  let bestAllow = true;

  for (const rule of rules.rules) {
    const regex = compileRobotsPattern(rule.pattern);
    if (!regex || !regex.test(path)) {
      continue;
    }
    const length = rule.pattern.length;
    if (length > bestLength || (length === bestLength && rule.allow)) {
      bestLength = length;
      bestAllow = rule.allow;
    }
  }

  return bestLength < 0 ? true : bestAllow;
}

async function readLimited(
  response: Response,
  maxBytes: number,
): Promise<Uint8Array> {
  const contentLength = Number(response.headers.get("content-length") ?? "");
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new WebsiteFetchError(
      `The response is larger than the ${Math.round(maxBytes / 1024 / 1024)} MB limit.`,
      response.status,
    );
  }

  if (!response.body) {
    return new Uint8Array();
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new WebsiteFetchError(
        `The response is larger than the ${Math.round(maxBytes / 1024 / 1024)} MB limit.`,
        response.status,
      );
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export class WebsiteFetcher {
  private readonly sourceUrl: URL;
  private readonly userAgent: string;
  private readonly authHeader: string | null;
  private readonly respectRobots: boolean;
  private readonly delayMs: number;
  private readonly timeoutMs: number;
  private readonly robotsCache = new Map<string, RobotsCacheEntry>();
  private lastRequestAt = 0;

  constructor(options: WebsiteFetcherOptions) {
    this.sourceUrl = new URL(options.sourceUrl);
    this.userAgent = (options.userAgent ?? DEFAULT_USER_AGENT)
      .replace(/[\r\n]+/g, " ")
      .trim()
      .slice(0, 240) || DEFAULT_USER_AGENT;
    this.authHeader = buildAuthHeader(options.auth);
    this.respectRobots = options.respectRobots;
    this.delayMs = Math.max(0, Math.min(options.delayMs, 10_000));
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  get origin(): string {
    return this.sourceUrl.origin;
  }

  async getSitemapUrls(): Promise<string[]> {
    const rules = await this.loadRobots(this.sourceUrl.origin);
    const sitemaps = rules?.sitemaps ?? [];
    return sitemaps.filter((url) => {
      try {
        const parsed = new URL(url);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    });
  }

  private async loadRobots(origin: string): Promise<RobotsRules | null> {
    if (!this.respectRobots) {
      return null;
    }

    const cached = this.robotsCache.get(origin);
    if (cached && cached.loadedAt + ROBOTS_TTL_MS > Date.now()) {
      return cached.rules;
    }

    let rules: RobotsRules | null = null;
    try {
      const result = await this.requestText(
        new URL("/robots.txt", origin),
        {
          maxBytes: MAX_ROBOTS_BYTES,
          skipRobots: true,
          external: false,
          expected: "robots",
        },
      );
      rules = parseRobots(result.text, this.userAgent);
    } catch {
      rules = null;
    }

    this.robotsCache.set(origin, { rules, loadedAt: Date.now() });
    return rules;
  }

  private async ensureRobotsAllowed(url: URL): Promise<void> {
    if (!this.respectRobots || !isSameSite(url, this.sourceUrl)) {
      return;
    }
    const rules = await this.loadRobots(url.origin);
    if (rules && !isAllowedByRobots(rules, url)) {
      throw new WebsiteFetchError(
        `robots.txt disallows ${url.pathname}. The importer respects the site's crawl rules.`,
        null,
      );
    }
  }

  private async waitForRateLimit(url: URL, skipRobots: boolean): Promise<void> {
    let delay = this.delayMs;
    if (!skipRobots && this.respectRobots) {
      const rules = await this.loadRobots(url.origin);
      if (rules) {
        delay = Math.max(delay, rules.crawlDelayMs);
      }
    }

    const waitMs = this.lastRequestAt + delay - Date.now();
    if (waitMs > 0) {
      await sleep(waitMs);
    }
    this.lastRequestAt = Date.now();
  }

  private buildHeaders(url: URL, referer: string | null): Headers {
    const headers = new Headers({
      "user-agent": this.userAgent,
      accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,image/avif,image/webp,image/*;q=0.7,*/*;q=0.5",
      "accept-language": "en-US,en;q=0.8,bn;q=0.7",
      "cache-control": "no-cache",
      pragma: "no-cache",
    });

    if (this.authHeader && isSameSite(url, this.sourceUrl)) {
      if (this.authHeader.toLowerCase().startsWith("basic ")) {
        headers.set("authorization", this.authHeader);
      } else if (this.authHeader.toLowerCase().startsWith("bearer ")) {
        headers.set("authorization", this.authHeader);
      } else {
        const separator = this.authHeader.indexOf(":");
        if (separator > 0) {
          headers.set(
            this.authHeader.slice(0, separator),
            this.authHeader.slice(separator + 1).trim(),
          );
        }
      }
    }

    if (referer) {
      headers.set("referer", referer);
    }

    return headers;
  }

  private async requestText(
    initialUrl: URL,
    options: {
      maxBytes: number;
      skipRobots: boolean;
      external: boolean;
      expected: "page" | "json" | "xml" | "robots";
    },
  ): Promise<FetchedText> {
    const result = await this.requestBytes(initialUrl, {
      maxBytes: options.maxBytes,
      skipRobots: options.skipRobots,
      external: options.external,
      expected: options.expected,
    });

    // Gzipped sitemap files (sitemap.xml.gz) arrive as raw gzip bodies —
    // transport decoding does not apply because no content-encoding is set.
    let bytes = result.bytes;
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      try {
        bytes = new Uint8Array(gunzipSync(bytes));
      } catch {
        // Keep the original bytes; XML parsing will simply find nothing.
      }
    }

    const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);

    return {
      finalUrl: result.finalUrl,
      status: result.status,
      contentType: result.contentType,
      text,
    };
  }

  private async requestBytes(
    initialUrl: URL,
    options: {
      maxBytes: number;
      skipRobots: boolean;
      external: boolean;
      expected: "page" | "json" | "xml" | "robots" | "image";
      referer?: string | null;
    },
  ): Promise<FetchedBytes> {
    let current = new URL(initialUrl.toString());

    for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
      if (current.protocol !== "http:" && current.protocol !== "https:") {
        throw new WebsiteFetchError("Only http:// and https:// URLs are supported.");
      }
      if (current.username || current.password) {
        throw new WebsiteFetchError("URLs containing credentials are not supported.");
      }
      if (current.port && current.port !== "80" && current.port !== "443") {
        throw new WebsiteFetchError("Only standard HTTP/HTTPS ports are allowed.");
      }
      if (!options.external && !isSameSite(current, this.sourceUrl)) {
        throw new WebsiteFetchError(
          `Refusing to leave the source website (${current.hostname}).`,
        );
      }

      await assertPublicHostname(current.hostname);

      if (!options.skipRobots) {
        await this.ensureRobotsAllowed(current);
      }
      await this.waitForRateLimit(current, options.skipRobots);

      let response: Response;
      try {
        response = await fetch(current, {
          method: "GET",
          redirect: "manual",
          headers: this.buildHeaders(current, options.referer ?? null),
          signal: AbortSignal.timeout(this.timeoutMs),
          cache: "no-store",
        });
      } catch (error) {
        if (error instanceof UnsafeUrlError) {
          throw new WebsiteFetchError(error.message);
        }
        if (error instanceof Error && error.name === "TimeoutError") {
          throw new WebsiteFetchError(
            `The request to ${current.hostname} timed out after ${Math.round(
              this.timeoutMs / 1000,
            )} seconds.`,
          );
        }
        throw new WebsiteFetchError(
          `Could not reach ${current.hostname}. ${error instanceof Error ? error.message : ""}`.trim(),
        );
      }

      const location = response.headers.get("location");
      if (
        response.status >= 300 &&
        response.status < 400 &&
        location
      ) {
        if (redirect === MAX_REDIRECTS) {
          throw new WebsiteFetchError("Too many redirects.", response.status);
        }
        let next: URL;
        try {
          next = new URL(location, current);
        } catch {
          throw new WebsiteFetchError("The site returned an invalid redirect.");
        }
        current = next;
        continue;
      }

      const contentType = (
        response.headers.get("content-type") ?? ""
      ).toLowerCase();

      if (!response.ok) {
        throw new WebsiteFetchError(
          `The site returned HTTP ${response.status}${
            contentType ? ` (${contentType.split(";")[0]})` : ""
          }.`,
          response.status,
        );
      }

      if (options.expected === "image") {
        if (
          contentType &&
          !contentType.startsWith("image/") &&
          !contentType.startsWith("application/octet-stream")
        ) {
          throw new WebsiteFetchError(
            `The image URL returned ${contentType.split(";")[0]}.`,
            response.status,
          );
        }
      } else if (options.expected === "json") {
        if (
          contentType &&
          !contentType.includes("json") &&
          !contentType.includes("text/plain") &&
          !contentType.includes("javascript")
        ) {
          throw new WebsiteFetchError(
            `Expected JSON but received ${contentType.split(";")[0]}.`,
            response.status,
          );
        }
      } else if (options.expected === "page" && contentType) {
        if (
          !contentType.includes("text/html") &&
          !contentType.includes("application/xhtml") &&
          !contentType.includes("text/plain")
        ) {
          throw new WebsiteFetchError(
            `Expected an HTML page but received ${contentType.split(";")[0]}.`,
            response.status,
          );
        }
      }

      const bytes = await readLimited(response, options.maxBytes);
      return {
        finalUrl: current.toString(),
        status: response.status,
        contentType,
        bytes,
      };
    }

    throw new WebsiteFetchError("Too many redirects.");
  }

  async fetchPage(url: string, maxBytes = 4 * 1024 * 1024): Promise<FetchedText> {
    return this.requestText(new URL(url), {
      maxBytes,
      skipRobots: false,
      external: false,
      expected: "page",
    });
  }

  async fetchXml(url: string, maxBytes = 8 * 1024 * 1024): Promise<FetchedText> {
    return this.requestText(new URL(url), {
      maxBytes,
      skipRobots: true,
      external: false,
      expected: "xml",
    });
  }

  async fetchJson(url: string, maxBytes = 12 * 1024 * 1024): Promise<unknown> {
    const result = await this.requestText(new URL(url), {
      maxBytes,
      skipRobots: false,
      external: false,
      expected: "json",
    });

    try {
      return JSON.parse(result.text) as unknown;
    } catch {
      throw new WebsiteFetchError(
        `The site returned invalid JSON from ${new URL(url).pathname}.`,
      );
    }
  }

  /**
   * JSON from the source's own API subdomain (api.example.com for
   * www.example.com). Callers must validate the host with
   * isSameRegistrableDomain first; SSRF hostname checks still apply.
   */
  async fetchJsonExternal(url: string, maxBytes = 12 * 1024 * 1024): Promise<unknown> {
    const result = await this.requestText(new URL(url), {
      maxBytes,
      skipRobots: true,
      external: true,
      expected: "json",
    });

    try {
      return JSON.parse(result.text) as unknown;
    } catch {
      throw new WebsiteFetchError(
        `The site returned invalid JSON from ${new URL(url).pathname}.`,
      );
    }
  }

  /**
   * Static JS asset text (same-site only) used to discover the API base
   * URL embedded in a JS storefront's bundles.
   */
  async fetchScriptText(url: string, maxBytes = 1_500_000): Promise<string> {
    const result = await this.requestText(new URL(url), {
      maxBytes,
      skipRobots: true,
      external: false,
      expected: "xml",
    });
    return result.text;
  }

  async fetchImage(
    url: string,
    maxBytes = 12 * 1024 * 1024,
  ): Promise<FetchedBytes> {
    const parsed = new URL(url);
    return this.requestBytes(parsed, {
      maxBytes,
      skipRobots: true,
      external: true,
      expected: "image",
      referer: `${parsed.origin}/`,
    });
  }
}
