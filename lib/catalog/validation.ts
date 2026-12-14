export type ProductValidationInput = {
  name: string;
  sellingPrice: number;
  sku: string | null;
  categoryId: string | null;
  imageUrl: string | null;
  availableStock: number;
};

export type ProductValidation = {
  errors: string[];
  warnings: string[];
};

/**
 * Shared publish gate. Only facts that make a product unsellable block
 * publishing; everything else is surfaced as an actionable warning so admins
 * can still publish a zero-stock item that will correctly display as sold out.
 */
export function validateProductForPublish(
  input: ProductValidationInput,
): ProductValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (input.name.trim().length < 2) {
    errors.push("Name needs at least 2 characters.");
  }

  if (!Number.isFinite(input.sellingPrice) || input.sellingPrice <= 0) {
    errors.push("Set a selling price above ৳0.");
  }

  if (!input.imageUrl) {
    warnings.push("No product image.");
  }

  if (!input.categoryId) {
    warnings.push("No category — storefront navigation will not include it.");
  }

  if (!input.sku || input.sku.trim().length === 0) {
    warnings.push("No SKU.");
  }

  if (input.availableStock <= 0) {
    warnings.push("No stock — it will show as out of stock.");
  }

  return { errors, warnings };
}

export function isPublishReady(validation: ProductValidation): boolean {
  return validation.errors.length === 0;
}
