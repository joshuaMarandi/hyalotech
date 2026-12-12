import { useCallback, useState } from "react";
import { View } from "react-native";
import { router, Stack, useFocusEffect } from "expo-router";
import { Icon } from "@/components/icon";
import { ticketTone } from "@/components/labels";
import { Badge, Banner, Button, Card, EmptyState, Row, Screen, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import { myTickets, type Ticket } from "@/lib/support";
import { colors } from "@/theme";

/** The user's own support tickets. Needs a connection. */
export default function SupportList() {
  const { t, tx, locale } = useI18n();
  const { session } = useSession();
  const [rows, setRows] = useState<Ticket[] | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = useCallback(() => {
    if (!session) return;
    setLoading(true);
    setError(false);
    myTickets(session.user.id)
      .then(setRows)
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [session]);

  useFocusEffect(load);

  return (
    <Screen footer={<Button icon="plus" label={t("support.new")} onPress={() => router.push("/support/new")} />}>
      <Stack.Screen options={{ title: t("support.title") }} />
      {error ? (
        <Banner tone="warning" icon="cloudOff" title={t("support.offline")} action={<Button variant="outline" icon="refresh" label={t("support.retry")} onPress={load} loading={loading} />} />
      ) : null}
      {rows && rows.length === 0 ? <EmptyState icon="message" title={t("support.empty")} text={t("support.emptyText")} /> : null}
      {(rows ?? []).map((r) => (
        <Card key={r.id} onPress={() => router.push({ pathname: "/support/[id]", params: { id: r.id } })}>
          <Row style={{ alignItems: "flex-start" }}>
            <View style={{ flex: 1, gap: 4 }}>
              <T variant="label" weight="semibold">
                {r.subject}
              </T>
              <T variant="caption" color={colors.mutedForeground}>
                {[r.ticket_code, formatDate(r.updated_at, locale), t("support.replies", { count: r.message_count })].join("  |  ")}
              </T>
            </View>
            <Icon name="chevronRight" color={colors.mutedForeground} />
          </Row>
          <Badge label={tx(`support.statuses.${r.status}`)} tone={ticketTone[r.status]} />
        </Card>
      ))}
    </Screen>
  );
}
