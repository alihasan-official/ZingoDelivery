import {
  ZingoBrandBanner,
  ZingoButton,
  ZingoLoading,
  ZingoNotice,
  ZingoScrollScreen,
  ZingoScreen,
  ZingoText,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { BRAND_LOGO } from "@/brand";
import { useRider } from "@/rider/RiderProvider";

/**
 * Shown when a signed-in account cannot use the rider console yet (pending
 * role, deactivated profile, or a profile lookup error).
 */
export function AccessGate() {
  const { access, profileError, reloadProfile } = useRider();
  const { signOut } = useAuth();

  if (access === "loading") {
    return (
      <ZingoScreen>
        <ZingoLoading />
      </ZingoScreen>
    );
  }

  const title =
    access === "inactive"
      ? "Rider account deactivated"
      : access === "error"
        ? "Could not verify your rider account"
        : "Rider access required";

  const body =
    access === "inactive"
      ? "Your rider profile is currently deactivated. Contact the Zingo admin team to reactivate it before claiming deliveries."
      : access === "error"
        ? (profileError ??
          "Check your connection and try again. If this keeps happening, sign out and back in.")
        : (profileError ??
          "This account is not set up as a Zingo rider yet. Ask the admin team to approve rider access for this email, then sign in again with the rider account.");

  return (
    <ZingoScreen>
      <ZingoScrollScreen contentContainerStyle={{ justifyContent: "center" }}>
        <ZingoBrandBanner
          logoSrc={BRAND_LOGO}
          title={title}
          subtitle="Zingo Rider works only for active rider profiles."
        />
        <ZingoNotice tone={access === "inactive" ? "info" : "danger"}>
          {body}
        </ZingoNotice>
        <ZingoText variant="caption" tone="subtle">
          Signed in as {profileError ? "another account" : "a non-rider account"}
          . Sign out and use the email and password approved for your rider
          profile.
        </ZingoText>
        <ZingoButton
          title="Try again"
          variant="secondary"
          onPress={() => reloadProfile()}
        />
        <ZingoButton
          title="Sign out"
          variant="danger"
          onPress={() => void signOut()}
        />
      </ZingoScrollScreen>
    </ZingoScreen>
  );
}
