import { useState } from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import { Icon } from "@/components/icon";
import { Card, EmptyState, Row, Screen, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatDate } from "@/lib/format";
import { useLocal } from "@/lib/repo";
import { listNews } from "@/lib/repo-records";
import { colors } from "@/theme";

/** News for the user's role, kept on the phone from the last sync. */
export default function NewsScreen() {
  const { t, locale } = useI18n();
  const news = useLocal(listNews);
  const [open, setOpen] = useState<string | null>(null);
  const sw = locale === "sw";

  return (
    <Screen>
      <Stack.Screen options={{ title: t("news.title") }} />
      {news.length === 0 ? (
        <EmptyState icon="message" title={t("news.empty")} text={t("news.emptyText")} />
      ) : (
        news.map((n) => {
          const expanded = open === n.id;
          return (
            <Card key={n.id} onPress={() => setOpen(expanded ? null : n.id)}>
              <Row style={{ alignItems: "flex-start" }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <T variant="label" weight="semibold">
                    {sw && n.title_sw ? n.title_sw : n.title_en}
                  </T>
                  <T variant="caption" color={colors.mutedForeground}>
                    {[n.pinned ? t("news.pinned") : null, formatDate(n.published_at, locale)].filter(Boolean).join("  |  ")}
                  </T>
                </View>
                <Icon name={expanded ? "chevronDown" : "chevronRight"} color={colors.mutedForeground} />
              </Row>
              <T numberOfLines={expanded ? undefined : 2}>{sw && n.body_sw ? n.body_sw : n.body_en}</T>
            </Card>
          );
        })
      )}
    </Screen>
  );
}
