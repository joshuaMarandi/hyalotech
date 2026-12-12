import { Linking } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { Button, Card, EmptyState, Screen, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { useLocal } from "@/lib/repo";
import { getLearning } from "@/lib/repo-records";
import { colors } from "@/theme";

export default function LearningDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, tx, locale } = useI18n();
  const r = useLocal(() => getLearning(id), [id]);
  if (!r) return <EmptyState icon="sprout" title={t("learning.notFound")} />;
  const sw = locale === "sw";
  const title = sw && r.title_sw ? r.title_sw : r.title_en;
  const summary = sw && r.summary_sw ? r.summary_sw : r.summary_en;
  const body = sw && r.body_sw ? r.body_sw : r.body_en;

  return (
    <Screen>
      <Stack.Screen options={{ title: tx(`learning.kinds.${r.kind}`) }} />
      <Card>
        <T variant="title">{title}</T>
        <T variant="caption" color={colors.mutedForeground}>
          {tx(`learning.topics.${r.category}`)}
        </T>
        {summary ? <T weight="medium">{summary}</T> : null}
      </Card>
      {body ? <T style={{ lineHeight: 24 }}>{body}</T> : null}
      {r.video_url && r.video_url.startsWith("https://") ? (
        <Button variant="outline" icon="globe" label={t("learning.watchVideo")} onPress={() => void Linking.openURL(r.video_url!)} />
      ) : null}
      {r.video_url ? (
        <T variant="caption" color={colors.mutedForeground}>
          {t("learning.videoNeedsData")}
        </T>
      ) : null}
    </Screen>
  );
}
