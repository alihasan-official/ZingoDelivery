import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";

import { DH_ORDER_STATUS_LABELS, isDhOrderStatus } from "@deliveryhobe/domain";
import {
  ZingoCard,
  ZingoLabelValue,
  ZingoLoading,
  ZingoNotice,
  ZingoScrollScreen,
  ZingoScreen,
  ZingoText,
} from "@zingo/design-system/react-native";

import { useAuth } from "@/auth/AuthProvider";
import { supabase } from "@/lib/supabase";

type OrderDetail = {
  id: string;
  order_code: string;
  status: string;
  pickup_address_text: string;
  dropoff_address_text: string;
  package_description: string;
  delivery_fee: number;
  cod_amount: number;
  rider_earning: number;
};

export default function RiderOrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id || !session?.user.id) {
      return;
    }
    let active = true;
    setLoading(true);
    supabase
      .from("dh_orders")
      .select(
        "id, order_code, status, pickup_address_text, dropoff_address_text, package_description, delivery_fee, cod_amount, rider_earning",
      )
      .eq("id", id)
      .maybeSingle()
      .then(({ data, error: queryError }) => {
        if (!active) {
          return;
        }
        if (queryError) {
          setError(queryError.message);
        } else if (!data) {
          setError("Order not found or not assigned to you.");
        } else {
          setOrder(data as OrderDetail);
        }
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, session?.user.id]);

  if (loading) {
    return (
      <ZingoScreen>
        <ZingoLoading />
      </ZingoScreen>
    );
  }

  return (
    <ZingoScrollScreen>
      {error ? <ZingoNotice>{error}</ZingoNotice> : null}
      {order ? (
        <>
          <ZingoText variant="eyebrow" tone="brand">
            {order.order_code}
          </ZingoText>
          <ZingoText variant="title1">
            {isDhOrderStatus(order.status)
              ? DH_ORDER_STATUS_LABELS[order.status]
              : order.status}
          </ZingoText>

          <ZingoCard>
            <ZingoLabelValue label="Pickup" value={order.pickup_address_text} />
            <ZingoLabelValue
              label="Drop-off"
              value={order.dropoff_address_text}
            />
            <ZingoLabelValue label="Package" value={order.package_description} />
            <ZingoLabelValue
              label="Delivery fee"
              value={`৳${Number(order.delivery_fee).toFixed(2)}`}
            />
            <ZingoLabelValue
              label="Cash on delivery"
              value={`৳${Number(order.cod_amount).toFixed(2)}`}
            />
            <ZingoLabelValue
              label="Rider earning"
              value={`৳${Number(order.rider_earning).toFixed(2)}`}
            />
          </ZingoCard>

          <ZingoText variant="caption" tone="subtle">
            Deep link target: dhrider://orders/{order.id}
          </ZingoText>
        </>
      ) : null}
    </ZingoScrollScreen>
  );
}
