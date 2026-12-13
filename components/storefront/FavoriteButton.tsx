"use client";

import { Heart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { createClient } from "@/lib/supabase/client";

export default function FavoriteButton({
  productId,
  productName,
  initialFavorite,
  isLoggedIn,
}: {
  productId: string;
  productName: string;
  initialFavorite: boolean;
  isLoggedIn: boolean;
}) {
  const router = useRouter();
  const [favorite, setFavorite] = useState(initialFavorite);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  const toggle = () => {
    setMessage(null);
    if (!isLoggedIn) {
      router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }

    const next = !favorite;
    setFavorite(next);

    startTransition(async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setFavorite(!next);
        router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
        return;
      }

      const { error } = next
        ? await supabase
            .from("product_favorites")
            .insert({ user_id: user.id, product_id: productId })
        : await supabase
            .from("product_favorites")
            .delete()
            .eq("user_id", user.id)
            .eq("product_id", productId);

      if (error) {
        setFavorite(!next);
        setMessage("Could not update favorites. Please try again.");
      }
    });
  };

  return (
    <>
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={favorite}
      aria-label={
        favorite
          ? `Remove ${productName} from favorites`
          : `Save ${productName} to favorites`
      }
      title={favorite ? "Saved to favorites" : "Save to favorites"}
      className="hit-area inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow-sm ring-1 ring-inset ring-slate-200 backdrop-blur transition hover:bg-white disabled:opacity-60"
    >
      <Heart
        size={17}
        aria-hidden="true"
        className={favorite ? "text-red-500" : "text-muted"}
        fill={favorite ? "currentColor" : "none"}
      />
    </button>
    {message && (
      <span role="alert" className="sr-only">
        {message}
      </span>
    )}
    </>
  );
}
