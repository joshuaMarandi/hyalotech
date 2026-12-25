import { useRef, useState } from "react";
import { View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Banner, Button, Card, Chip, EmptyState, IconButton, Row, Screen, SelectField, T, TextField } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatTzs } from "@/lib/format";
import { dealerProducts, placeOrder } from "@/lib/market";
import { useOnline } from "@/lib/online";
import { listFarmers, newId, useLocal } from "@/lib/repo";
import { colors } from "@/theme";

const PAYMENTS = ["cash", "mobile_money", "bank", "credit"] as const;

/** A dealer's catalogue; the farmer picks quantities and places the order. */
export default function DealerScreen() {
  const { dealer, name } = useLocalSearchParams<{ dealer: string; name?: string }>();
  const { t, tx } = useI18n();
  const products = useOnline(`dealer-products:${dealer}`, () => dealerProducts(dealer));
  // Only farmers already on the server can order.
  const farmers = useLocal(() => listFarmers().filter((f) => f.id), []);
  const [farmerKey, setFarmerKey] = useState<string | null>(farmers.length === 1 ? farmers[0].key : null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [payment, setPayment] = useState<string>("cash");
  const [fulfilment, setFulfilment] = useState<string>("pickup");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // One id per order attempt, so a retry after a lost answer does not order twice.
  const clientUuid = useRef(newId());

  const list = products.data ?? [];
  const chosen = list.filter((p) => (qty[p.id] ?? 0) > 0);
  const total = chosen.reduce((s, p) => s + p.price_tzs * (qty[p.id] ?? 0), 0);
  const step = (id: string, d: number) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(999, (q[id] ?? 0) + d)) }));

  const submit = async () => {
    const farmer = farmers.find((f) => f.key === farmerKey);
    if (!farmer?.id) return setError(t("market.chooseFarmer"));
    if (chosen.length === 0) return setError(t("market.chooseItems"));
    setSaving(true);
    setError(null);
    try {
      await placeOrder({
        farmerId: farmer.id,
        dealerId: dealer,
        items: chosen.map((p) => ({ product_id: p.id, quantity: qty[p.id] })),
        payment,
        fulfilment,
        notes: notes.trim() || null,
        clientUuid: clientUuid.current,
      });
      router.back();
    } catch (e) {
      setError(e instanceof Error && /network|fetch/i.test(e.message) ? t("market.offline") : t("market.orderFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      footer={
        <Button
          icon="check"
          label={chosen.length ? t("market.placeOrder", { total: formatTzs(total) }) : t("market.chooseItems")}
          onPress={() => void submit()}
          loading={saving}
          disabled={chosen.length === 0}
        />
      }
    >
      <Stack.Screen options={{ title: name ?? t("market.dealer") }} />
      {products.offline ? <Banner tone="warning" icon="cloudOff" title={t("market.offline")} action={<Button variant="outline" icon="refresh" label={t("market.retry")} onPress={products.refresh} />} /> : null}
      {error ? <Banner tone="destructive" title={error} /> : null}
      {products.data && list.length === 0 ? <EmptyState icon="sprout" title={t("market.noProducts")} /> : null}
      {list.map((p) => (
        <Card key={p.id}>
          <Row style={{ alignItems: "flex-start" }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T variant="label" weight="semibold">
                {p.name}
              </T>
              <T variant="caption" color={colors.mutedForeground}>
                {[tx(`market.categories.${p.category}`), p.pack_size ? `${p.pack_size} ${p.pack_unit ?? ""}` : null].filter(Boolean).join("  |  ")}
              </T>
              <T weight="semibold">{formatTzs(p.price_tzs)}</T>
              {!p.in_stock ? <T color={colors.warning}>{t("market.outOfStock")}</T> : p.stock_status === "low_stock" ? <T color={colors.warning}>{t("market.lowStock")}</T> : null}
            </View>
            {p.in_stock ? (
              <Row gap={4}>
                <IconButton icon="minus" label={t("market.less", { name: p.name })} onPress={() => step(p.id, -1)} />
                <T weight="semibold" style={{ minWidth: 28, textAlign: "center" }}>
                  {qty[p.id] ?? 0}
                </T>
                <IconButton icon="plus" label={t("market.more", { name: p.name })} onPress={() => step(p.id, 1)} />
              </Row>
            ) : null}
          </Row>
        </Card>
      ))}
      {list.length ? (
        <>
          {farmers.length !== 1 ? (
            <SelectField
              label={t("market.forFarmer")}
              required
              value={farmerKey}
              options={farmers.map((f) => ({ value: f.key, label: `${f.full_name}  |  ${f.farmer_code}` }))}
              onChange={setFarmerKey}
              hint={farmers.length === 0 ? t("market.farmerNotSynced") : undefined}
            />
          ) : null}
          <View style={{ gap: 8 }}>
            <T variant="label" weight="medium">
              {t("market.payment")}
            </T>
            <Row style={{ flexWrap: "wrap" }}>
              {PAYMENTS.map((m) => (
                <Chip key={m} label={tx(`market.payments.${m}`)} selected={payment === m} onPress={() => setPayment(m)} />
              ))}
            </Row>
            <T variant="label" weight="medium">
              {t("market.fulfilment")}
            </T>
            <Row>
              {(["pickup", "delivery"] as const).map((f) => (
                <Chip key={f} label={tx(`market.fulfilments.${f}`)} selected={fulfilment === f} onPress={() => setFulfilment(f)} />
              ))}
            </Row>
          </View>
          <TextField label={t("market.notes")} value={notes} onChangeText={setNotes} multiline placeholder={t("market.notesPlaceholder")} />
          <T variant="caption" color={colors.mutedForeground}>
            {t("market.payNote")}
          </T>
        </>
      ) : null}
    </Screen>
  );
}
