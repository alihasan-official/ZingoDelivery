"use client";

import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";

import { resizeImage } from "@/lib/images/resize";
import { createClient } from "@/lib/supabase/client";
import { adminButtonSecondary, adminLabel } from "@/lib/ui/admin";

const BUCKET = "product-images";

export default function ImageUploader({
  value,
  onChange,
  onUploadingChange,
  label = "Product image",
  previewAlt = "Product preview",
  inputId = "product-image",
  pathPrefix = "products",
  helpText = "Photos are resized to max 800px in WebP (JPEG fallback) before uploading, so gallery photos stay fast.",
  maxDimension = 800,
}: {
  value: string;
  onChange: (url: string) => void;
  onUploadingChange: (uploading: boolean) => void;
  label?: string;
  previewAlt?: string;
  inputId?: string;
  pathPrefix?: string;
  helpText?: string;
  maxDimension?: number;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    setError(null);
    setIsUploading(true);
    onUploadingChange(true);

    try {
      const { blob, extension, contentType } = await resizeImage(
        file,
        maxDimension,
      );
      const supabase = createClient();
      const path = `${pathPrefix}/${crypto.randomUUID()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(path, blob, {
          contentType,
          cacheControl: "31536000",
          upsert: false,
        });

      if (uploadError) {
        throw new Error(uploadError.message);
      }

      const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
      onChange(data.publicUrl);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Upload failed. Check your connection and try again.",
      );
    } finally {
      setIsUploading(false);
      onUploadingChange(false);
    }
  }

  return (
    <div>
      <span className={adminLabel}>{label}</span>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-dashed border-line bg-surface-2">
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={value}
              alt={previewAlt}
              className="h-full w-full object-cover"
            />
          ) : (
            <ImagePlus
              size={26}
              className="text-subtle"
              aria-hidden="true"
            />
          )}
        </div>

        <div className="min-w-0">
          <input
            ref={fileInputRef}
            id={inputId}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={handleFileChange}
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className={adminButtonSecondary}
            >
              {isUploading ? (
                <Loader2
                  size={15}
                  className="animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <ImagePlus size={15} aria-hidden="true" />
              )}
              {isUploading
                ? "Uploading..."
                : value
                  ? "Replace image"
                  : "Upload image"}
            </button>

            {value && !isUploading && (
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setError(null);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-100 dark:bg-red-950/40 dark:text-red-200 dark:border-red-900 dark:hover:bg-red-900/50"
              >
                <Trash2 size={15} aria-hidden="true" />
                Remove
              </button>
            )}
          </div>

          <p className="mt-2 max-w-sm text-xs text-muted">{helpText}</p>

          {error && (
            <p role="alert" className="mt-1 text-xs font-medium text-red-600">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
