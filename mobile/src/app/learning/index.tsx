import { useState } from "react";
import { View } from "react-native";
import { router, Stack } from "expo-router";
import { Icon } from "@/components/icon";
import { Card, Chip, EmptyState, Row, Screen, SearchInput, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { useLocal } from "@/lib/repo";
import { listLearning } from "@/lib/repo-records";
import { colors } from "@/theme";

/** Learning resources, readable offline after a sync. */
export default function LearningList() {
  const { t, tx, locale } = useI18n();
  const all = useLocal(listLearning);
  const [q, setQ] = useState("");
  const [topic, setTopic] = useState<string | null>(null);
  const sw = locale === "sw";
  const topics = [...new Set(all.map((r) => r.category))];
  const needle = q.trim().toLowerCase();
  const rows = all.filter(
    (r) =>
      (!topic || r.category === topic) &&
      (!needle || [r.title_en, r.title_sw, r.summary_en, r.summary_sw].some((v) => v?.toLowerCase().includes(needle))),
  );

  return (
    <Screen>
      <Stack.Screen options={{ title: t("learning.title") }} />
      <SearchInput value={q} onChangeText={setQ} placeholder={t("learning.search")} />
      {topics.length > 1 ? (
        <Row style={{ flexWrap: "wrap" }}>
          <Chip label={t("learning.all")} selected={topic === null} onPress={() => setTopic(null)} />
          {topics.map((c) => (
            <Chip key={c} label={tx(`learning.topics.${c}`)} selected={topic === c} onPress={() => setTopic(c)} />
          ))}
        </Row>
      ) : null}
      {rows.length === 0 ? (
        <EmptyState icon="sprout" title={all.length ? t("common.noResults") : t("learning.empty")} text={all.length ? undefined : t("learning.emptyText")} />
      ) : (
        rows.map((r) => (
          <Card key={r.id} onPress={() => router.push({ pathname: "/learning/[id]", params: { id: r.id } })}>
            <Row style={{ alignItems: "flex-start" }}>
              <View style={{ flex: 1, gap: 4 }}>
                <T variant="label" weight="semibold">
                  {sw && r.title_sw ? r.title_sw : r.title_en}
                </T>
                <T variant="caption" color={colors.mutedForeground}>
                  {[tx(`learning.kinds.${r.kind}`), tx(`learning.topics.${r.category}`)].join("  |  ")}
                </T>
                {r.summary_en || r.summary_sw ? (
                  <T numberOfLines={2} color={colors.mutedForeground}>
                    {sw && r.summary_sw ? r.summary_sw : r.summary_en}
                  </T>
                ) : null}
              </View>
              <Icon name="chevronRight" color={colors.mutedForeground} />
            </Row>
          </Card>
        ))
      )}
    </Screen>
  );
}
