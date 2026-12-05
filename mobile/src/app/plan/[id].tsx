import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { Icon } from "@/components/icon";
import { cropLabel } from "@/components/labels";
import { Banner, Button, Card, EmptyState, InfoRow, Row, Screen, SectionTitle, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatDate, formatHa, todayIso } from "@/lib/format";
import { useLocal } from "@/lib/repo";
import { getPlan, setTaskDone } from "@/lib/repo-soil";
import { enableReminders, rescheduleReminders } from "@/lib/reminders";
import { colors, minTouchTarget } from "@/theme";
import * as Notifications from "expo-notifications";

export default function PlanDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, tx, locale } = useI18n();
  const plan = useLocal(() => getPlan(id), [id]);
  const [reminders, setReminders] = useState<boolean | null>(null);

  useEffect(() => {
    void Notifications.getPermissionsAsync().then((p) => setReminders(p.granted));
  }, []);

  if (!plan) return <EmptyState icon="sprout" title={t("plans.notFound")} />;
  const today = todayIso();
  const fmt = (n: number) => String(Math.round(n * 100) / 100);

  return (
    <Screen>
      <Stack.Screen options={{ title: plan.rec_code }} />
      <Card>
        <T variant="title">{t("plans.headline", { crop: cropLabel(plan.crop, locale) })}</T>
        <InfoRow label={t("plans.area")} value={formatHa(plan.area_ha)} />
        <InfoRow label={t("plans.plantingDate")} value={formatDate(plan.planting_date, locale)} />
        <InfoRow label={t("plans.approvedOn")} value={formatDate(plan.approved_at, locale)} />
      </Card>

      {reminders === false ? (
        <Banner
          tone="info"
          title={t("plans.remindersOff")}
          action={
            <Button
              variant="outline"
              label={t("plans.turnOnReminders")}
              onPress={async () => {
                const ok = await enableReminders();
                setReminders(ok);
                if (ok) await rescheduleReminders();
              }}
            />
          }
        />
      ) : null}

      <SectionTitle>{t("plans.calendar")}</SectionTitle>
      {plan.calendar.map((c) => {
        const done = Boolean(c.done_at);
        const overdue = !done && c.due_on < today;
        return (
          <Pressable
            key={c.id}
            onPress={() => {
              setTaskDone(plan.id, c.id, !done);
              void rescheduleReminders().catch(() => undefined);
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            accessibilityLabel={c.activity}
            style={{ minHeight: minTouchTarget }}
          >
            <Card>
              <Row style={{ alignItems: "flex-start" }} gap={12}>
                <Icon name={done ? "checkSquare" : "square"} color={done ? colors.success : colors.mutedForeground} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="semibold" color={overdue ? colors.destructive : colors.foreground}>
                    {formatDate(c.due_on, locale)}
                    {overdue ? `  |  ${t("plans.overdue")}` : ""}
                  </T>
                  <T color={done ? colors.mutedForeground : colors.foreground} style={done ? { textDecorationLine: "line-through" } : undefined}>
                    {c.activity}
                  </T>
                </View>
              </Row>
            </Card>
          </Pressable>
        );
      })}

      <SectionTitle>{t("plans.products")}</SectionTitle>
      {plan.items.length === 0 ? (
        <T color={colors.mutedForeground}>{t("plans.noProducts")}</T>
      ) : (
        plan.items.map((i) => (
          <Card key={i.id}>
            <T variant="label" weight="semibold">
              {i.product_name}
            </T>
            <T color={colors.mutedForeground}>{tx(`plans.stages.${i.stage}`)}</T>
            <InfoRow label={t("plans.perHa")} value={`${fmt(i.rate_per_ha)} ${i.unit}`} />
            <InfoRow label={t("plans.total")} value={`${fmt(i.total_quantity)} ${i.unit}`} />
            {i.method ? <InfoRow label={t("plans.how")} value={tx(`plans.methods.${i.method}`)} /> : null}
          </Card>
        ))
      )}

      {plan.explanation ? (
        <>
          <SectionTitle>{t("plans.explanation")}</SectionTitle>
          <Card>
            <T>{plan.explanation}</T>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
