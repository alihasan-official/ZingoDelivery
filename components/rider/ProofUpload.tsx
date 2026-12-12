"use client";

import { Camera, CheckCircle2, ImagePlus, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type ChangeEvent } from "react";

import { resizeImage } from "@/lib/images/resize";
import { createClient } from "@/lib/supabase/client";

export default function ProofUpload({
  orderId,
  initialProofUrl,
}: {
  orderId: string;
  initialProofUrl?: string | null;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploaded, setUploaded] = useState(Boolean(initialProofUrl));
  const [error, setError] = useState<string | null>(null);

  const shownUrl = previewUrl ?? initialProofUrl ?? null;

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError(null);
    setPreviewUrl(URL.createObjectURL(file));
    setUploading(true);

    try {
      const { blob, extension, contentType } = await resizeImage(file, 1000);
      const supabase = createClient();
      const path = `${orderId}/proof.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("delivery-proofs")
        .upload(path, blob, { contentType, upsert: true });

      if (uploadError) {
        throw new Error(uploadError.message);
      }

      const { error: rpcError } = await supabase.rpc("attach_delivery_proof", {
        p_order_id: orderId,
        p_path: path,
      });

      if (rpcError) {
        throw new Error(rpcError.message);
      }

      setUploaded(true);
      router.refresh();
    } catch (caught) {
      setUploaded(false);
      setError(
        caught instanceof Error
          ? caught.message
          : "Photo upload failed. You can still complete the delivery.",
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
      <p className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
        <Camera size={16} aria-hidden="true" className="text-brand-600" />
        Proof of delivery photo
        <span className="text-[11px] font-semibold text-slate-500">(optional)</span>
      </p>
      <p className="mt-0.5 text-xs text-slate-600">
        Snap the handover so the customer and admin can confirm it. Delivery
        still works without a photo.
      </p>

      {shownUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={shownUrl}
          alt="Delivery proof preview"
          className="mt-2 h-36 w-full rounded-xl object-cover"
        />
      )}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={handleFile}
        aria-label="Choose proof photo"
      />

      <button
        type="button"
        disabled={uploading}
        onClick={() => fileRef.current?.click()}
        className="mt-2.5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-slate-700 disabled:opacity-60"
      >
        {uploading ? (
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        ) : uploaded ? (
          <CheckCircle2 size={16} aria-hidden="true" />
        ) : (
          <ImagePlus size={16} aria-hidden="true" />
        )}
        {uploading
          ? "Uploading photo…"
          : uploaded
            ? "Replace proof photo"
            : "Add proof photo"}
      </button>

      {uploaded && !uploading && (
        <p className="mt-1.5 text-center text-[11px] font-semibold text-emerald-700">
          Proof saved on this order.
        </p>
      )}
      {error && (
        <p className="mt-1.5 text-center text-[11px] font-semibold text-red-600">
          {error} You can still complete the delivery below.
        </p>
      )}
    </div>
  );
}
