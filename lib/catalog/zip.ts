import { createHash } from "node:crypto";

import { unzipSync } from "fflate";

import {
  detectImageType,
  imageDimensions,
  MAX_IMAGE_PIXELS,
  type DetectedImageType,
} from "@/lib/catalog/imageType";

export const MAX_ARCHIVE_BYTES = 150 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
export const MAX_ARCHIVE_IMAGES = 500;
export const MAX_UNCOMPRESSED_BYTES = 600 * 1024 * 1024;
export const MAX_ARCHIVE_PATH_LENGTH = 400;
export const MAX_COMPRESSION_RATIO = 250;

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const JUNK_BASENAMES = new Set([".ds_store", "thumbs.db", "desktop.ini"]);

export class CatalogZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CatalogZipError";
  }
}

export type ZipImageEntry = {
  /** Normalised path inside the archive (forward slashes). */
  filePath: string;
  /** Exact path key used by the ZIP reader for extraction. */
  archivePath: string;
  fileName: string;
  directorySegments: string[];
  categorySegments: string[];
  categoryPath: string;
  fileSize: number;
  extensionHint: "jpg" | "png" | "webp";
};

export type ZipListing = {
  entries: ZipImageEntry[];
  ignoredFiles: number;
  totalUncompressed: number;
  archiveCategoryName: string;
};

export type ExtractedZipImage = {
  data: Uint8Array;
  mime: DetectedImageType["mime"];
  extension: DetectedImageType["extension"];
  width: number | null;
  height: number | null;
  sha256: string;
};

export function isZipArchive(buffer: Uint8Array): boolean {
  if (buffer.length < 4) {
    return false;
  }
  return (
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    ((buffer[2] === 0x03 && buffer[3] === 0x04) ||
      (buffer[2] === 0x05 && buffer[3] === 0x06) ||
      (buffer[2] === 0x07 && buffer[3] === 0x08))
  );
}

function titleCase(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (word.length <= 2 && word === word.toUpperCase()) {
        return word;
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

function safelyDecodeUri(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Turn a filename/folder name into a readable draft name, never inventing content. */
export function humanizeFileLabel(value: string): string {
  const decoded = safelyDecodeUri(value)
    .replace(/\.[A-Za-z0-9]{1,8}$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\-]+/g, " ")
    .replace(/^\d{1,4}[\s._-]+/, "")
    .replace(/\s+/g, " ")
    .trim();

  const label = titleCase(decoded);
  return label.length > 0 ? label.slice(0, 120) : "";
}

export function deriveArchiveCategoryName(archiveFileName: string): string {
  const label = humanizeFileLabel(archiveFileName);
  return (label || "Imported Products").slice(0, 60);
}

function isJunkPath(segments: string[]): boolean {
  if (segments.length === 0) {
    return true;
  }
  if (segments.some((segment) => segment.toLowerCase() === "__macosx")) {
    return true;
  }
  if (segments.some((segment) => segment.startsWith("."))) {
    return true;
  }
  const base = segments[segments.length - 1].toLowerCase();
  return JUNK_BASENAMES.has(base);
}

function isSymbolicLink(attrs: number): boolean {
  const unixMode = attrs >>> 16;
  return (unixMode & 0o170000) === 0o120000;
}

function normalizeArchivePath(rawPath: string): string[] {
  const replaced = rawPath.replace(/\\/g, "/");

  if (replaced.includes("\0") || /[\u0000-\u001f]/.test(replaced)) {
    throw new CatalogZipError("An archive filename contains control characters.");
  }
  if (replaced.startsWith("/") || /^[A-Za-z]:/.test(replaced)) {
    throw new CatalogZipError("Absolute paths are not allowed in uploaded ZIP files.");
  }

  const segments = replaced
    .split("/")
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0 && segment !== ".");

  if (segments.some((segment) => segment === "..")) {
    throw new CatalogZipError("Path traversal is not allowed in uploaded ZIP files.");
  }
  if (
    segments.some((segment) => segment.length > 100) ||
    segments.join("/").length > MAX_ARCHIVE_PATH_LENGTH
  ) {
    throw new CatalogZipError("An archive path is too long.");
  }

  return segments;
}

export function deriveCategorySegments(
  archiveCategoryName: string,
  directorySegments: string[],
): string[] {
  const segments: string[] = [];

  const push = (label: string) => {
    const clean = label.trim();
    if (!clean) {
      return;
    }
    const previous = segments[segments.length - 1];
    if (
      previous &&
      previous.toLowerCase() === clean.toLowerCase()
    ) {
      return;
    }
    segments.push(clean);
  };

  push(archiveCategoryName);
  for (const segment of directorySegments) {
    push(humanizeFileLabel(segment));
  }

  if (segments.length === 0) {
    push("Imported Products");
  }

  return segments.slice(0, 12);
}

export function categoryPathFromSegments(segments: string[]): string {
  return segments.join(" / ");
}

/**
 * Inspect the ZIP central directory without inflating image data. Every image
 * is checked for path safety, duplicate names, size limits, compression type,
 * symlinks and ZIP-bomb ratios before the archive is accepted.
 */
export function inspectZipArchive(
  buffer: Uint8Array,
  archiveFileName: string,
): ZipListing {
  if (!isZipArchive(buffer)) {
    throw new CatalogZipError("This file is not a valid ZIP archive.");
  }
  if (buffer.byteLength > MAX_ARCHIVE_BYTES) {
    throw new CatalogZipError("The ZIP file is larger than 150 MB.");
  }

  const archiveCategoryName = deriveArchiveCategoryName(archiveFileName);
  const entries: ZipImageEntry[] = [];
  const seenPaths = new Set<string>();
  let ignoredFiles = 0;
  let totalUncompressed = 0;

  try {
    unzipSync(buffer, {
      filter: (file) => {
        const rawName = file.name;
        const isDirectory =
          rawName.endsWith("/") || (file.attrs >>> 16 & 0o170000) === 0o040000;

        if (isDirectory) {
          return false;
        }

        let segments: string[];
        try {
          segments = normalizeArchivePath(rawName);
        } catch (error) {
          throw error instanceof Error
            ? error
            : new CatalogZipError("Invalid archive path.");
        }

        if (isJunkPath(segments)) {
          ignoredFiles += 1;
          return false;
        }

        if (isSymbolicLink(file.attrs)) {
          throw new CatalogZipError(
            `Symlinks are not allowed in ZIP files (${rawName}).`,
          );
        }

        const fileName = segments[segments.length - 1];
        const dotIndex = fileName.lastIndexOf(".");
        const extension =
          dotIndex >= 0 ? fileName.slice(dotIndex).toLowerCase() : "";

        if (!IMAGE_EXTENSIONS.has(extension)) {
          ignoredFiles += 1;
          return false;
        }

        if (file.compression !== 0 && file.compression !== 8) {
          throw new CatalogZipError(
            `Unsupported compression in ${rawName}. Re-zip with standard deflate.`,
          );
        }

        if (file.originalSize <= 0) {
          throw new CatalogZipError(`${rawName} is an empty image.`);
        }

        if (file.originalSize > MAX_IMAGE_BYTES) {
          throw new CatalogZipError(
            `${rawName} is larger than 12 MB. Compress large photos first.`,
          );
        }

        if (
          file.size > 0 &&
          file.originalSize / file.size > MAX_COMPRESSION_RATIO
        ) {
          throw new CatalogZipError(
            `${rawName} has a suspicious compression ratio.`,
          );
        }

        const normalizedPath = segments.join("/");
        if (seenPaths.has(normalizedPath.toLowerCase())) {
          throw new CatalogZipError(
            `The ZIP contains two files named ${normalizedPath}.`,
          );
        }
        seenPaths.add(normalizedPath.toLowerCase());

        totalUncompressed += file.originalSize;
        if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
          throw new CatalogZipError(
            "The ZIP expands beyond the 600 MB safety limit.",
          );
        }

        const directorySegments = segments.slice(0, -1);
        const categorySegments = deriveCategorySegments(
          archiveCategoryName,
          directorySegments,
        );
        const extensionHint =
          extension === ".png" ? "png" : extension === ".webp" ? "webp" : "jpg";

        entries.push({
          filePath: normalizedPath,
          archivePath: rawName,
          fileName,
          directorySegments,
          categorySegments,
          categoryPath: categoryPathFromSegments(categorySegments),
          fileSize: file.originalSize,
          extensionHint,
        });

        if (entries.length > MAX_ARCHIVE_IMAGES) {
          throw new CatalogZipError(
            `A single ZIP can contain at most ${MAX_ARCHIVE_IMAGES} product images.`,
          );
        }

        return false;
      },
    });
  } catch (error) {
    if (error instanceof CatalogZipError) {
      throw error;
    }
    const message =
      error instanceof Error ? error.message : "Unknown ZIP read error";
    throw new CatalogZipError(
      `The ZIP could not be read. It may be encrypted or corrupt (${message}).`,
    );
  }

  if (entries.length === 0) {
    throw new CatalogZipError(
      "No JPG, PNG or WebP product photos were found in this ZIP.",
    );
  }

  entries.sort((a, b) => a.filePath.localeCompare(b.filePath));

  return {
    entries,
    ignoredFiles,
    totalUncompressed,
    archiveCategoryName,
  };
}

/**
 * Inflate only the requested entries (one worker chunk). The returned images
 * have already been checked for real magic bytes, pixel limits and hashes.
 */
export function extractZipImages(
  buffer: Uint8Array,
  entries: Array<Pick<ZipImageEntry, "archivePath" | "filePath">>,
): Map<string, ExtractedZipImage> {
  const wanted = new Map(entries.map((entry) => [entry.archivePath, entry]));
  let extracted: Record<string, Uint8Array>;

  try {
    extracted = unzipSync(buffer, {
      filter: (file) => wanted.has(file.name),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    throw new CatalogZipError(`Image extraction failed: ${message}`);
  }

  const images = new Map<string, ExtractedZipImage>();

  for (const entry of entries) {
    const data = extracted[entry.archivePath];
    if (!data) {
      throw new CatalogZipError(`Could not extract ${entry.filePath}.`);
    }
    if (data.byteLength <= 0 || data.byteLength > MAX_IMAGE_BYTES) {
      throw new CatalogZipError(`${entry.filePath} has an invalid size.`);
    }

    const type = detectImageType(data);
    if (!type) {
      throw new CatalogZipError(
        `${entry.filePath} is not a real JPG, PNG or WebP image.`,
      );
    }

    const dimensions = imageDimensions(data, type);
    if (
      dimensions &&
      dimensions.width * dimensions.height > MAX_IMAGE_PIXELS
    ) {
      throw new CatalogZipError(
        `${entry.filePath} is too large in pixels (max 40 MP).`,
      );
    }

    images.set(entry.filePath, {
      data,
      mime: type.mime,
      extension: type.extension,
      width: dimensions?.width ?? null,
      height: dimensions?.height ?? null,
      sha256: createHash("sha256").update(data).digest("hex"),
    });
  }

  return images;
}
