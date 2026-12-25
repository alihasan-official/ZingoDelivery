import { useState } from "react";
import { Pressable, View } from "react-native";

import {
  ZingoButton,
  ZingoFlex,
  ZingoInput,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { Icon } from "@/components/ui";
import { reportDeliveryIssue } from "@/rider/api";
import type { RiderIssueCategory } from "@/rider/types";

const CATEGORIES: ReadonlyArray<{ value: RiderIssueCategory; label: string }> = [
  { value: "customer_unavailable", label: "Customer unavailable" },
  { value: "wrong_address", label: "Wrong address / pin" },
  { value: "item_issue", label: "Item issue" },
  { value: "payment_issue", label: "Payment issue" },
  { value: "accident", label: "Accident / emergency" },
  { value: "other", label: "Other" },
];

/** Collapsible delivery-issue report form backed by rider_issue_reports. */
export function IssueReportForm({
  orderId,
  riderId,
}: {
  orderId: string;
  riderId: string;
}) {
  const { colors, spacing } = useZingoTheme();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<RiderIssueCategory | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function submit() {
    if (busy) {
      return;
    }
    if (!category) {
      setError("Choose what went wrong with this delivery.");
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    const result = await reportDeliveryIssue(
      riderId,
      orderId,
      category,
      note.trim() || null,
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setSuccess(result.message);
    setCategory(null);
    setNote("");
  }

  return (
    <View
      style={{
        borderRadius: 16,
        borderWidth: 1,
        borderColor: "#FDE68A",
        backgroundColor: "#FFFBEB",
        overflow: "hidden",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: spacing.md,
          paddingVertical: 12,
        }}
      >
        <Icon name="alert-circle-outline" size={18} color="#B45309" />
        <View style={{ flex: 1 }}>
          <ZingoText variant="body" style={{ fontWeight: "800", color: "#92400E" }}>
            Report a delivery issue
          </ZingoText>
          <ZingoText variant="caption" style={{ color: "#B45309" }}>
            Send a note to the Zingo admin team about this order.
          </ZingoText>
        </View>
        <Icon
          name={open ? "chevron-up" : "chevron-down"}
          size={18}
          color="#B45309"
        />
      </Pressable>

      {open ? (
        <ZingoFlex
          direction="column"
          spacing={10}
          style={{
            paddingHorizontal: spacing.md,
            paddingBottom: spacing.md,
          }}
        >
          <ZingoFlex direction="row" spacing={8} style={{ flexWrap: "wrap" }}>
            {CATEGORIES.map((item) => {
              const active = category === item.value;
              return (
                <Pressable
                  key={item.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    setCategory(item.value);
                    setError(null);
                  }}
                  style={{
                    minHeight: 40,
                    paddingHorizontal: 12,
                    borderRadius: 999,
                    justifyContent: "center",
                    borderWidth: 1,
                    borderColor: active ? "#B45309" : "#FDE68A",
                    backgroundColor: active ? "#B45309" : colors.surface,
                  }}
                >
                  <ZingoText
                    variant="label"
                    style={{ color: active ? colors.white : "#92400E" }}
                  >
                    {item.label}
                  </ZingoText>
                </Pressable>
              );
            })}
          </ZingoFlex>

          <ZingoInput
            label="Details (optional)"
            placeholder="Tell the admin team what happened"
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={500}
            numberOfLines={3}
            style={{ minHeight: 88, textAlignVertical: "top" }}
          />

          {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}
          {success ? <ZingoNotice tone="success">{success}</ZingoNotice> : null}

          <ZingoButton
            title={busy ? "Sending report…" : "Send report to admin"}
            loading={busy}
            disabled={busy}
            onPress={() => void submit()}
          />
        </ZingoFlex>
      ) : null}
    </View>
  );
}
