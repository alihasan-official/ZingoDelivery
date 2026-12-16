export type SupportContact = {
  phone: string | null;
  email: string | null;
};

/**
 * Optional public support contact channels. Set NEXT_PUBLIC_SUPPORT_PHONE
 * and/or NEXT_PUBLIC_SUPPORT_EMAIL in the deployment environment to publish
 * them in the footer and support page. Nothing is shown when unset.
 */
export function getSupportContact(): SupportContact {
  const phone = process.env.NEXT_PUBLIC_SUPPORT_PHONE?.trim() || null;
  const email = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || null;
  return { phone, email };
}
