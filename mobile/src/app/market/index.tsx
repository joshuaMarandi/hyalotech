import { useState } from "react";
import { Linking, View } from "react-native";
import { router, Stack } from "expo-router";
import { Icon } from "@/components/icon";
import { orderTone } from "@/components/labels";
import { Badge, Banner, Button, Card, Chip, ConfirmModal, EmptyState, Row, Screen, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatDate, formatDateTime, formatTzs } from "@/lib/format";
import { capturePoint } from "@/lib/location";
import { cancelOrder, dealersNear, myOrders } from "@/lib/market";
import { useOnline } from "@/lib/online";
import { useSession } from "@/lib/session";
import { colors } from "@/theme";

/** Nearest agro-dealers and the farmer's orders. Needs a connection; the last list is kept. */
export default function Market() {
  const { t, tx, locale } = useI18n();
  const { can } = useSession();
  const [tab, setTab] = useState<"dealers" | "orders">("dealers");
  const [cancelling, setCancelling] = useState<string | null>(null);
  const dealers = useOnline("dealers-near", async () => {
    const gps = await capturePoint();
    const p = "point" in gps ? gps.point : null;
    return dealersNear(p?.lat ?? null, p?.lng ?? null);
  });
  const orders = useOnline("my-orders", myOrders);
  const current = tab === "dealers" ? dealers : orders;

  const doCancel = async () => {
    if (!cancelling) return;
    const id = cancelling;
    setCancelling(null);
    try {
      await cancelOrder(id);
      orders.refresh();
    } catch {
      orders.refresh();
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: t("market.title") }} />
      <Row>
        <Chip label={t("market.dealers")} selected={tab === "dealers"} onPress={() => setTab("dealers")} />
        <Chip label={t("market.orders")} selected={tab === "orders"} onPress={() => setTab("orders")} />
      </Row>
      {current.offline ? (
        <Banner
          tone="warning"
          icon="cloudOff"
          title={t("market.offline")}
          text={current.savedAt ? t("market.savedAt", { time: formatDateTime(current.savedAt, locale) }) : undefined}
          action={<Button variant="outline" icon="refresh" label={t("market.retry")} onPress={current.refresh} loading={current.loading} />}
        />
      ) : null}

      {tab === "dealers" ? (
        dealers.data && dealers.data.length === 0 ? (
          <EmptyState icon="mapPin" title={t("market.noDealers")} />
        ) : (
          (dealers.data ?? []).map((d) => (
            <Card key={d.id} onPress={() => router.push({ pathname: "/market/[dealer]", params: { dealer: d.id, name: d.business_name } })}>
              <Row style={{ alignItems: "flex-start" }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <T variant="label" weight="semibold">
                    {d.business_name}
                  </T>
                  <T variant="caption" color={colors.mutedForeground}>
                    {[d.distance_km != null ? t("market.km", { km: d.distance_km.toFixed(1) }) : null, d.address, d.region_name].filter(Boolean).join("  |  ")}
                  </T>
                  {d.delivers ? <Badge label={t("market.delivers")} tone="info" /> : null}
                </View>
                <Icon name="chevronRight" color={colors.mutedForeground} />
              </Row>
              {d.phone ? (
                <Button variant="ghost" icon="phone" label={t("market.call", { phone: d.phone })} onPress={() => void Linking.openURL(`tel:${d.phone!.replace(/\s/g, "")}`)} style={{ justifyContent: "flex-start" }} />
              ) : null}
            </Card>
          ))
        )
      ) : orders.data && orders.data.length === 0 ? (
        <EmptyState icon="clipboard" title={t("market.noOrders")} text={t("market.noOrdersText")} />
      ) : (
        (orders.data ?? []).map((o) => (
          <Card key={o.id}>
            <Row style={{ alignItems: "flex-start" }}>
              <View style={{ flex: 1, gap: 4 }}>
                <T variant="label" weight="semibold">
                  {o.dealer_name}
                </T>
                <T variant="caption" color={colors.mutedForeground}>
                  {[o.order_code, formatDate(o.placed_at, locale), t("market.items", { count: o.item_count })].join("  |  ")}
                </T>
              </View>
              <T weight="semibold">{formatTzs(o.total_tzs)}</T>
            </Row>
            <Row style={{ flexWrap: "wrap" }}>
              <Badge label={tx(`market.statuses.${o.status}`)} tone={orderTone[o.status] ?? "neutral"} />
              <Badge label={tx(`market.fulfilments.${o.fulfilment}`)} tone="neutral" />
            </Row>
            {o.dealer_notes ? <T color={colors.mutedForeground}>{t("market.dealerNote", { note: o.dealer_notes })}</T> : null}
            {can("orders", "create") && (o.status === "placed" || o.status === "accepted") ? (
              <Button variant="ghost" icon="x" label={t("market.cancel")} onPress={() => setCancelling(o.id)} style={{ justifyContent: "flex-start" }} />
            ) : null}
          </Card>
        ))
      )}
      <ConfirmModal
        open={cancelling !== null}
        title={t("market.cancelTitle")}
        message={t("market.cancelText")}
        confirmLabel={t("market.cancel")}
        destructive
        onCancel={() => setCancelling(null)}
        onConfirm={() => void doCancel()}
      />
    </Screen>
  );
}
