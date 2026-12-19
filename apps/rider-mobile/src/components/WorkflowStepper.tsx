import { View } from "react-native";

import { ZingoText, useZingoTheme } from "@zingo/design-system/react-native";

import { Icon } from "@/components/ui";

export type WorkflowStep = {
  key: string;
  label: string;
};

/**
 * Horizontal progress rail for the rider delivery flow:
 * accepted -> shopping -> purchase confirmation -> navigate/deliver.
 */
export function WorkflowStepper({
  steps,
  currentIndex,
  accessibilityLabel,
}: {
  steps: ReadonlyArray<WorkflowStep>;
  /** Zero-based index of the step currently in progress. */
  currentIndex: number;
  accessibilityLabel?: string;
}) {
  const { colors } = useZingoTheme();
  const safeIndex = Math.max(0, Math.min(steps.length - 1, currentIndex));
  const summary = steps
    .map((step, index) =>
      index < safeIndex
        ? `${step.label}: done`
        : index === safeIndex
          ? `${step.label}: current`
          : `${step.label}: pending`,
    )
    .join(". ");

  return (
    <View
      accessible
      accessibilityLabel={accessibilityLabel ?? `Delivery progress. ${summary}`}
      style={{ gap: 8 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {steps.map((step, index) => {
          const done = index < safeIndex;
          const current = index === safeIndex;
          const active = done || current;
          return (
            <View
              key={step.key}
              style={{
                flexDirection: "row",
                alignItems: "center",
                flex: index === steps.length - 1 ? 0 : 1,
              }}
            >
              <View
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: done
                    ? colors.brand700
                    : current
                      ? colors.brand50
                      : colors.surface2,
                  borderWidth: current ? 2 : 1,
                  borderColor: active ? colors.brand700 : colors.line,
                }}
              >
                {done ? (
                  <Icon name="checkmark" size={14} color={colors.white} />
                ) : (
                  <ZingoText
                    variant="caption"
                    style={{
                      fontSize: 11,
                      fontWeight: "900",
                      color: current ? colors.brand700 : colors.subtle,
                    }}
                  >
                    {index + 1}
                  </ZingoText>
                )}
              </View>
              {index < steps.length - 1 ? (
                <View
                  style={{
                    flex: 1,
                    height: 3,
                    marginHorizontal: 4,
                    borderRadius: 999,
                    backgroundColor: done ? colors.brand700 : colors.line,
                  }}
                />
              ) : null}
            </View>
          );
        })}
      </View>

      <View style={{ flexDirection: "row" }}>
        {steps.map((step, index) => {
          const done = index < safeIndex;
          const current = index === safeIndex;
          return (
            <View
              key={`${step.key}:label`}
              style={{
                flex: 1,
                paddingRight: index === steps.length - 1 ? 0 : 4,
              }}
            >
              <ZingoText
                variant="caption"
                numberOfLines={2}
                style={{
                  fontSize: 10,
                  lineHeight: 13,
                  fontWeight: current ? "900" : "600",
                  color: done
                    ? colors.brand700
                    : current
                      ? colors.content
                      : colors.subtle,
                }}
              >
                {step.label}
              </ZingoText>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Maps a single active order onto the four-step rider workflow. */
export function singleOrderStepIndex(order: {
  status: string;
  items: ReadonlyArray<{ item_status: string }>;
}): number {
  if (order.status === "out_for_delivery") {
    return 3;
  }
  if (order.status === "delivered") {
    return 4;
  }
  const allPicked =
    order.items.length > 0 &&
    order.items.every((item) => item.item_status === "purchased");
  if (allPicked) {
    return 2;
  }
  return 1;
}

export const SINGLE_ORDER_STEPS: ReadonlyArray<WorkflowStep> = [
  { key: "accepted", label: "Accepted" },
  { key: "shopping", label: "Shop items" },
  { key: "picked", label: "Confirm pickup" },
  { key: "deliver", label: "Deliver & collect" },
];
