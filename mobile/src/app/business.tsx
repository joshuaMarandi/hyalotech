import { View } from "react-native";
import { router, Stack } from "expo-router";
import { cropLabel } from "@/components/labels";
import { Badge, Banner, Button, Card, EmptyState, InfoRow, Row, Screen, SectionTitle, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatDate, formatDateTime, formatTzs } from "@/lib/format";
import { myLoans, myPnl } from "@/lib/market";
import { useOnline } from "@/lib/online";
import { useSession } from "@/lib/session";
import { colors } from "@/theme";

/** Profit and loss per crop and season, and loans. Kept from the last connection. */
export default function Business() {
  const { t, tx, locale } = useI18n();
  const { can } = useSession();
  const pnl = useOnline(can("finance", "view") ? "pnl" : null, myPnl);
  const loans = useOnline(can("loans", "view") ? "loans" : null, myLoans);
  const offline = pnl.offline || loans.offline;
  const savedAt = pnl.savedAt ?? loans.savedAt;
  const profitColor = (n: number) => (n < 0 ? colors.destructive : colors.success);

  return (
    <Screen>
      <Stack.Screen options={{ title: t("business.title") }} />
      {offline ? (
        <Banner
          tone="warning"
          icon="cloudOff"
          title={t("market.offline")}
          text={savedAt ? t("market.savedAt", { time: formatDateTime(savedAt, locale) }) : undefined}
          action={
            <Button
              variant="outline"
              icon="refresh"
              label={t("market.retry")}
              onPress={() => {
                pnl.refresh();
                loans.refresh();
              }}
            />
          }
        />
      ) : null}

      <Button variant="outline" icon="calendar" label={t("budget.open")} onPress={() => router.push("/budget")} />

      {can("finance", "view") ? (
        <>
          <SectionTitle>{t("business.pnl")}</SectionTitle>
          <T variant="caption" color={colors.mutedForeground}>
            {t("business.pnlNote")}
          </T>
          {pnl.data && pnl.data.length === 0 ? <T color={colors.mutedForeground}>{t("business.noPnl")}</T> : null}
          {(pnl.data ?? []).map((r) => (
            <Card key={r.id}>
              <T variant="label" weight="semibold">
                {[r.crop ? cropLabel(r.crop, locale) : t("business.noCrop"), r.season].filter(Boolean).join("  |  ")}
              </T>
              {r.farm_code ? (
                <T variant="caption" color={colors.mutedForeground}>
                  {r.farm_code}
                </T>
              ) : null}
              <InfoRow label={t("business.income")} value={formatTzs(r.income_tzs)} />
              <InfoRow label={t("business.expenses")} value={formatTzs(r.expense_tzs)} />
              <Row>
                <T style={{ flex: 1 }} color={colors.mutedForeground}>
                  {r.profit_tzs < 0 ? t("business.loss") : t("business.profit")}
                </T>
                <T weight="semibold" color={profitColor(r.profit_tzs)}>
                  {formatTzs(r.profit_tzs)}
                </T>
              </Row>
            </Card>
          ))}
        </>
      ) : null}

      {can("loans", "view") ? (
        <>
          <SectionTitle>{t("business.loans")}</SectionTitle>
          {loans.data && loans.data.length === 0 ? <EmptyState icon="clipboard" title={t("business.noLoans")} /> : null}
          {(loans.data ?? []).map((l) => (
            <Card key={l.id}>
              <Row style={{ alignItems: "flex-start" }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T variant="label" weight="semibold">
                    {l.lender_name}
                  </T>
                  <T variant="caption" color={colors.mutedForeground}>
                    {[l.loan_code, l.due_on ? t("business.due", { date: formatDate(l.due_on, locale) }) : null].filter(Boolean).join("  |  ")}
                  </T>
                </View>
                <Badge label={l.is_overdue ? t("business.overdue") : tx(`business.loanStatuses.${l.status}`)} tone={l.is_overdue ? "destructive" : l.status === "repaid" ? "success" : "info"} />
              </Row>
              <InfoRow label={t("business.totalDue")} value={formatTzs(l.total_due_tzs)} />
              <InfoRow label={t("business.paid")} value={formatTzs(l.paid_tzs)} />
              <InfoRow label={t("business.balance")} value={formatTzs(l.balance_tzs)} />
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
