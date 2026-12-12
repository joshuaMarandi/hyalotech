import { RefreshControl, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { Icon, type IconName } from "@/components/icon";
import { cropLabel } from "@/components/labels";
import { Button, Card, InfoRow, Row, SectionTitle, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatDate, formatHa, formatTzs, todayIso } from "@/lib/format";
import { currentPrices, myPnl } from "@/lib/market";
import { useOnline } from "@/lib/online";
import { listFarmers, listFarms, useLocal } from "@/lib/repo";
import { listNews, listRecords } from "@/lib/repo-records";
import { listSamples, upcomingTasks } from "@/lib/repo-soil";
import { useSession } from "@/lib/session";
import { useSync } from "@/lib/sync-provider";
import { colors } from "@/theme";

/** A farmer's home: this season, next tasks, latest soil report, money and prices (FR-KNW-06). */
export function FarmerHome() {
  const { t, locale } = useI18n();
  const { profile, can } = useSession();
  const sync = useSync();
  const me = useLocal(() => listFarmers()[0] ?? null);
  const farms = useLocal(() => (me ? listFarms(me.key) : []), [me?.key]);
  const year = todayIso().slice(0, 4);
  const records = useLocal(() => (me ? listRecords({ farmerKey: me.key, limit: 500 }) : []), [me?.key]);
  const tasks = useLocal(() => upcomingTasks().slice(0, 3));
  const report = useLocal(() => (me ? (listSamples({ farmerKey: me.key }).find((s) => s.status === "approved") ?? null) : null), [me?.key]);
  const news = useLocal(() => listNews()[0] ?? null);
  const pnl = useOnline(can("finance", "view") ? "pnl" : null, myPnl);
  const prices = useOnline(can("price_references", "view") ? "prices" : null, currentPrices);

  const thisYear = records.filter((r) => r.on_date.startsWith(year));
  const spentLocal = thisYear.filter((r) => r.kind === "expense").reduce((s, r) => s + Number(r.amount_tzs ?? 0), 0);
  const seasonRows = (pnl.data ?? []).filter((r) => (r.season ?? "").startsWith(year));
  const income = seasonRows.reduce((s, r) => s + r.income_tzs, 0);
  const spent = seasonRows.length ? seasonRows.reduce((s, r) => s + r.expense_tzs, 0) : spentLocal;
  const hectares = farms.reduce((s, f) => s + (f.size_ha ?? 0), 0);

  const quick: { icon: IconName; label: string; href: "/market" | "/business" | "/learning" | "/news"; show: boolean }[] = [
    { icon: "sprout", label: t("home.market"), href: "/market", show: can("agro_dealers", "view") },
    { icon: "clipboard", label: t("home.money"), href: "/business", show: can("finance", "view") || can("loans", "view") },
    { icon: "star", label: t("learning.title"), href: "/learning", show: can("learning_resources", "view") },
    { icon: "message", label: t("news.title"), href: "/news", show: can("news", "view") },
  ];

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={
        <RefreshControl
          refreshing={sync.syncing}
          onRefresh={() => {
            void sync.syncNow();
            pnl.refresh();
            prices.refresh();
          }}
          colors={[colors.accent]}
        />
      }
    >
      <T variant="title">{profile?.full_name ? t("assignments.greeting", { name: profile.full_name.split(" ")[0] }) : t("home.title")}</T>

      <Row style={{ flexWrap: "wrap" }}>
        {quick
          .filter((q) => q.show)
          .map((q) => (
            <Button key={q.href} variant="outline" icon={q.icon} label={q.label} onPress={() => router.push(q.href)} />
          ))}
      </Row>

      <Card>
        <T variant="label" weight="semibold">
          {t("home.season", { year })}
        </T>
        <InfoRow label={t("home.farms")} value={farms.length ? `${farms.length}  |  ${formatHa(hectares)}` : t("home.noFarms")} />
        <InfoRow label={t("home.activities")} value={String(thisYear.filter((r) => r.kind === "activity").length)} />
        <InfoRow label={t("home.harvests")} value={String(thisYear.filter((r) => r.kind === "harvest").length)} />
        <InfoRow label={t("home.spent")} value={formatTzs(spent)} />
        {seasonRows.length ? <InfoRow label={t("home.income")} value={formatTzs(income)} /> : null}
        {seasonRows.length ? (
          <Row>
            <T style={{ flex: 1 }} color={colors.mutedForeground}>
              {income - spent < 0 ? t("business.loss") : t("business.profit")}
            </T>
            <T weight="semibold" color={income - spent < 0 ? colors.destructive : colors.success}>
              {formatTzs(income - spent)}
            </T>
          </Row>
        ) : null}
        {me ? (
          <Button variant="ghost" icon="plus" label={t("home.addRecord")} onPress={() => router.push({ pathname: "/farmer/[key]", params: { key: me.key } })} style={{ justifyContent: "flex-start" }} />
        ) : null}
      </Card>

      <SectionTitle>{t("home.nextTasks")}</SectionTitle>
      {tasks.length === 0 ? (
        <T color={colors.mutedForeground}>{t("home.noTasks")}</T>
      ) : (
        tasks.map(({ plan, entry }) => (
          <Card key={entry.id} onPress={() => router.push({ pathname: "/plan/[id]", params: { id: plan.id } })}>
            <Row>
              <View style={{ flex: 1, gap: 2 }}>
                <T>{entry.activity}</T>
                <T variant="caption" color={entry.due_on < todayIso() ? colors.warning : colors.mutedForeground}>
                  {[formatDate(entry.due_on, locale), cropLabel(plan.crop, locale)].join("  |  ")}
                </T>
              </View>
              <Icon name="chevronRight" color={colors.mutedForeground} />
            </Row>
          </Card>
        ))
      )}

      <SectionTitle>{t("home.soilReport")}</SectionTitle>
      {report ? (
        <Card onPress={() => router.push({ pathname: "/sample/[key]", params: { key: report.key } })}>
          <Row>
            <View style={{ flex: 1, gap: 2 }}>
              <T variant="label">{report.sample_code}</T>
              <T variant="caption" color={colors.mutedForeground}>
                {formatDate(report.sampled_on, locale)}
              </T>
            </View>
            <Icon name="chevronRight" color={colors.mutedForeground} />
          </Row>
        </Card>
      ) : (
        <T color={colors.mutedForeground}>{t("home.noReport")}</T>
      )}

      {prices.data && prices.data.length ? (
        <>
          <SectionTitle>{t("home.prices")}</SectionTitle>
          <Card>
            {prices.data.slice(0, 6).map((p) => (
              <InfoRow key={p.id} label={[p.name, p.pack_size ? `${p.pack_size} ${p.pack_unit ?? ""}` : null].filter(Boolean).join(" ")} value={formatTzs(p.price_tzs)} />
            ))}
            <T variant="caption" color={colors.mutedForeground}>
              {t("home.pricesNote", { date: formatDate(prices.data[0].effective_from, locale) })}
            </T>
          </Card>
        </>
      ) : null}

      {news ? (
        <>
          <SectionTitle>{t("news.title")}</SectionTitle>
          <Card onPress={() => router.push("/news")}>
            <T variant="label" weight="semibold">
              {locale === "sw" && news.title_sw ? news.title_sw : news.title_en}
            </T>
            <T numberOfLines={2} color={colors.mutedForeground}>
              {locale === "sw" && news.body_sw ? news.body_sw : news.body_en}
            </T>
          </Card>
        </>
      ) : null}
    </ScrollView>
  );
}
