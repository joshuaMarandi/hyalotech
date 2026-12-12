import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { router } from "expo-router";
import { FarmerHome } from "@/components/farmer-home";
import { Icon } from "@/components/icon";
import { assignmentTone, farmerName, surveyTitle } from "@/components/labels";
import { Badge, Banner, Button, Card, Chip, EmptyState, Row, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatDate, todayIso } from "@/lib/format";
import { listAssignments, listResponses, useLocal } from "@/lib/repo";
import { useSession } from "@/lib/session";
import { useSync } from "@/lib/sync-provider";
import { colors } from "@/theme";

type Filter = "open" | "completed";

export default function Home() {
  const { profile } = useSession();
  return profile?.role_key === "farmer" ? <FarmerHome /> : <Assignments />;
}

function Assignments() {
  const { t, tx, locale } = useI18n();
  const { profile } = useSession();
  const sync = useSync();
  const [filter, setFilter] = useState<Filter>("open");
  const all = useLocal(listAssignments);
  const corrections = useLocal(() => listResponses({ status: "needs_correction" }).length);
  const today = todayIso();
  const rows = all.filter((a) => (filter === "open" ? a.status !== "completed" : a.status === "completed"));

  return (
    <FlatList
      data={rows}
      keyExtractor={(a) => a.id}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={<RefreshControl refreshing={sync.syncing} onRefresh={() => void sync.syncNow()} colors={[colors.accent]} />}
      ListHeaderComponent={
        <View style={{ gap: 12 }}>
          <T variant="title">{profile?.full_name ? t("assignments.greeting", { name: profile.full_name.split(" ")[0] }) : t("tabs.assignments")}</T>
          {corrections > 0 ? (
            <Banner
              tone="destructive"
              title={t("assignments.correctionsTitle")}
              text={t("assignments.correctionsText", { count: corrections })}
            />
          ) : null}
          <Row>
            <Chip label={t("assignments.open")} selected={filter === "open"} onPress={() => setFilter("open")} />
            <Chip label={t("assignments.completed")} selected={filter === "completed"} onPress={() => setFilter("completed")} />
          </Row>
        </View>
      }
      ListEmptyComponent={
        <EmptyState
          icon="clipboard"
          title={filter === "open" ? t("assignments.emptyTitle") : t("assignments.emptyCompleted")}
          text={sync.lastSync ? t("assignments.emptyText") : t("assignments.notSynced")}
          action={<Button variant="outline" icon="refresh" label={t("sync.syncNow")} onPress={() => void sync.syncNow()} loading={sync.syncing} />}
        />
      }
      renderItem={({ item: a }) => {
        const title = a.kind === "visit" ? t("assignments.visit") : (surveyTitle(a.survey_id, locale) ?? t("assignments.surveyMissing"));
        const farmer = farmerName(a.farmer_id);
        const overdue = a.due_on && a.due_on < today && a.status !== "completed";
        return (
          <Card onPress={() => router.push({ pathname: "/assignment/[id]", params: { id: a.id } })}>
            <Row style={{ alignItems: "flex-start" }}>
              <View style={{ flex: 1, gap: 4 }}>
                <T variant="label" weight="semibold">
                  {title}
                </T>
                {farmer ? (
                  <Row gap={6}>
                    <Icon name="user" size={16} color={colors.mutedForeground} />
                    <T variant="caption" color={colors.mutedForeground}>
                      {farmer}
                    </T>
                  </Row>
                ) : null}
              </View>
              <Icon name="chevronRight" color={colors.mutedForeground} />
            </Row>
            <Row style={{ flexWrap: "wrap" }}>
              <Badge label={tx(`assignments.status.${a.status}`)} tone={assignmentTone[a.status]} />
              {a.due_on ? (
                <Badge label={t(overdue ? "assignments.overdue" : "assignments.due", { date: formatDate(a.due_on, locale) })} tone={overdue ? "warning" : "neutral"} />
              ) : null}
              {a.kind === "survey" ? (
                <T variant="caption" color={colors.mutedForeground}>
                  {a.target_count ? t("assignments.progress", { done: a.response_count, target: a.target_count }) : t("assignments.responses", { count: a.response_count })}
                </T>
              ) : null}
            </Row>
          </Card>
        );
      }}
    />
  );
}
