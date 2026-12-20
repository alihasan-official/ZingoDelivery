import { View } from "react-native";

import { ZingoText, useZingoTheme } from "@zingo/design-system/react-native";

import { Icon } from "@/components/ui";
import {
  SINGLE_ORDER_STEPS,
  singleOrderStepIndex,
  type WorkflowStep,
} from "@/lib/riderFlow";

export { SINGLE_ORDER_STEPS, singleOrderStepIndex };
export type { WorkflowStep };

/**
 * Compact horizontal stage rail for the rider delivery flow:
 * Accepted → Shopping → Purchase completed → On the way → Delivered.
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
      style={{ gap: 5 }}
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
                  width: 22,
                  height: 22,
                  borderRadius: 11,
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
                  <Icon name="checkmark" size={13} color={colors.white} />
                ) : (
                  <ZingoText
                    variant="caption"
                    style={{
                      fontSize: 10,
                      lineHeight: 12,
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
                    height: 2.5,
                    marginHorizontal: 3,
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
                paddingRight: index === steps.length - 1 ? 0 : 3,
              }}
            >
              <ZingoText
                variant="caption"
                numberOfLines={2}
                style={{
                  fontSize: 9.5,
                  lineHeight: 12,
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
