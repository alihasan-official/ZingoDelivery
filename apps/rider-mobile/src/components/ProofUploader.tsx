import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { ActivityIndicator, Image, View } from "react-native";

import {
  ZingoFlex,
  ZingoNotice,
  ZingoText,
  useZingoTheme,
} from "@zingo/design-system/react-native";

import { Icon, PillButton } from "@/components/ui";
import { uploadDeliveryProof } from "@/rider/api";

/**
 * Captures and uploads an optional delivery proof photo to the private
 * delivery-proofs bucket, then attaches it to the order via
 * attach_delivery_proof().
 */
export function ProofUploader({
  orderId,
  onUploaded,
}: {
  orderId: string;
  onUploaded?: (uploaded: boolean) => void;
}) {
  const { colors, spacing } = useZingoTheme();
  const [preview, setPreview] = useState<string | null>(null);
  const [uploaded, setUploaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function pick(source: "camera" | "library") {
    if (busy) {
      return;
    }
    setError(null);
    setNotice(null);
    try {
      if (source === "camera") {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setError(
            "Camera permission is required to take a proof photo. Allow camera access in system settings or choose one from your gallery.",
          );
          return;
        }
      }
      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ["images"],
              allowsEditing: false,
              quality: 0.4,
              base64: true,
              exif: false,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ["images"],
              allowsEditing: false,
              quality: 0.4,
              base64: true,
              exif: false,
              selectionLimit: 1,
            });
      if (result.canceled) {
        return;
      }
      const asset = result.assets[0];
      if (!asset) {
        return;
      }
      if (typeof asset.fileSize === "number" && asset.fileSize > 4_900_000) {
        setError(
          "That photo is larger than 5 MB. Retake it or pick a smaller image.",
        );
        return;
      }
      const base64 = asset.base64;
      if (!base64) {
        setError("Could not read that photo. Try taking a new one.");
        return;
      }
      setPreview(asset.uri);
      setBusy(true);
      setUploaded(false);
      const response = await uploadDeliveryProof(orderId, base64);
      if (!response.ok) {
        setError(response.message);
        onUploaded?.(false);
        return;
      }
      setUploaded(true);
      setNotice(response.message);
      onUploaded?.(true);
    } catch {
      setError(
        "Photo upload failed. Check your connection and try again — you can still complete the delivery without a photo.",
      );
      onUploaded?.(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ZingoFlex
      direction="column"
      spacing={8}
      style={{
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: colors.line,
        borderRadius: 16,
        backgroundColor: colors.surface2,
        padding: spacing.md,
      }}
    >
      <ZingoFlex direction="row" spacing={6} alignItems="center">
        <Icon name="camera-outline" size={17} color={colors.brand700} />
        <ZingoText variant="body" style={{ fontWeight: "800", flex: 1 }}>
          Proof of delivery photo
        </ZingoText>
        <ZingoText variant="caption" tone="muted">
          Optional
        </ZingoText>
      </ZingoFlex>
      <ZingoText variant="caption" tone="muted">
        Snap the handover so the customer and admin can confirm it. Delivery
        still works without a photo.
      </ZingoText>

      {preview ? (
        <Image
          source={{ uri: preview }}
          accessibilityLabel="Delivery proof preview"
          resizeMode="cover"
          style={{
            width: "100%",
            height: 150,
            borderRadius: 12,
            backgroundColor: colors.line,
          }}
        />
      ) : null}

      <ZingoFlex direction="row" spacing={8}>
        <View style={{ flex: 1 }}>
          <PillButton
            label={busy ? "Uploading…" : "Take photo"}
            icon="camera-outline"
            tone="brand"
            disabled={busy}
            onPress={() => void pick("camera")}
          />
        </View>
        <View style={{ flex: 1 }}>
          <PillButton
            label="Gallery"
            icon="images-outline"
            disabled={busy}
            onPress={() => void pick("library")}
          />
        </View>
      </ZingoFlex>

      {busy ? (
        <ZingoFlex direction="row" spacing={8} alignItems="center">
          <ActivityIndicator size="small" color={colors.brand700} />
          <ZingoText variant="caption" tone="muted">
            Uploading proof photo…
          </ZingoText>
        </ZingoFlex>
      ) : null}

      {uploaded && notice ? (
        <ZingoNotice tone="success">{notice}</ZingoNotice>
      ) : null}
      {error ? <ZingoNotice tone="danger">{error}</ZingoNotice> : null}
    </ZingoFlex>
  );
}
