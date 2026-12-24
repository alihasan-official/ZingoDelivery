import { Redirect, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";

import { DH_ORDER_STATUS_LABELS, isDhOrderStatus } from "@zingodelivery/domain";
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
  created_at: string;
};

export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, loading: authLoading } = useAuth();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) {
      return;
    }
    if (!session?.user.id) {
      setOrder(null);
      setLoading(false);
      return;
    }
    if (!id) {
      setOrder(null);
      setError("Order not found or not accessible.");
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    supabase
      .from("dh_orders")
      .select(
        "id, order_code, status, pickup_address_text, dropoff_address_text, package_description, delivery_fee, cod_amount, created_at",
      )
      .eq("id", id)
      .maybeSingle()
      .then(({ data, error: queryError }) => {
        if (!active) {
          return;
        }
        if (queryError) {
          setOrder(null);
          setError(queryError.message);
        } else if (!data) {
          setOrder(null);
          setError("Order not found or not accessible.");
        } else {
          setOrder(data as OrderDetail);
          setError(null);
        }
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, id, session?.user.id]);

  if (authLoading || (loading && session)) {
    return (
      <ZingoScreen>
        <ZingoLoading />
      </ZingoScreen>
    );
  }

  if (!session) {
    return <Redirect href="/sign-in" />;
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
          </ZingoCard>

          <ZingoText variant="caption" tone="subtle">
            Deep link target: dhcustomer://orders/{order.id}
          </ZingoText>
        </>
      ) : null}
    </ZingoScrollScreen>
  );
}
