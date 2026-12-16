"use client";

import { Archive } from "lucide-react";
import { useActionState } from "react";

import { archiveMerchantProduct } from "@/app/merchant/products/actions";
import FormFeedback from "@/components/admin/FormFeedback";
import SubmitButton from "@/components/admin/SubmitButton";
import { emptyFormState } from "@/lib/forms/types";

export default function MerchantProductActions({
  productId,
}: {
  productId: string;
}) {
  const [state, action] = useActionState(
    archiveMerchantProduct,
    emptyFormState,
  );

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="product_id" value={productId} />
      <FormFeedback error={state.error} success={state.success} />
      <SubmitButton
        variant="danger"
        pendingLabel="Archiving…"
        confirmMessage="Archive this product and hide it from the storefront?"
      >
        <Archive size={15} aria-hidden="true" />
        Archive product
      </SubmitButton>
    </form>
  );
}
