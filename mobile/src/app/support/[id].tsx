import { useCallback, useState } from "react";
import { View } from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { ticketTone } from "@/components/labels";
import { Badge, Banner, Button, Card, Screen, T, TextField } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatDateTime } from "@/lib/format";
import { useSession } from "@/lib/session";
import { getTicket, replyTicket, type Ticket, type TicketMessage } from "@/lib/support";
import { colors } from "@/theme";

export default function TicketDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, tx, locale } = useI18n();
  const { session } = useSession();
  const [data, setData] = useState<{ ticket: Ticket; messages: TicketMessage[] } | null>(null);
  const [error, setError] = useState(false);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);

  const load = useCallback(() => {
    setError(false);
    getTicket(id)
      .then(setData)
      .catch(() => setError(true));
  }, [id]);
  useFocusEffect(load);

  const send = async () => {
    const body = reply.trim();
    if (!body) return;
    setSending(true);
    try {
      await replyTicket(id, body);
      setReply("");
      load();
    } catch {
      setError(true);
    } finally {
      setSending(false);
    }
  };

  const me = session?.user.id;
  const ticket = data?.ticket;
  return (
    <Screen>
      <Stack.Screen options={{ title: ticket?.ticket_code ?? t("support.title") }} />
      {error ? <Banner tone="warning" icon="cloudOff" title={t("support.offline")} action={<Button variant="outline" icon="refresh" label={t("support.retry")} onPress={load} />} /> : null}
      {ticket ? (
        <>
          <Card>
            <T variant="title">{ticket.subject}</T>
            <Badge label={tx(`support.statuses.${ticket.status}`)} tone={ticketTone[ticket.status]} />
            <T>{ticket.body}</T>
            <T variant="caption" color={colors.mutedForeground}>
              {formatDateTime(ticket.created_at, locale)}
            </T>
          </Card>
          {data.messages.map((m) => (
            <Card key={m.id} style={m.author_id === me ? undefined : { borderColor: colors.accent }}>
              <T variant="caption" weight="semibold" color={colors.mutedForeground}>
                {m.author_id === me ? t("support.you") : t("support.team")}  |  {formatDateTime(m.created_at, locale)}
              </T>
              <T>{m.body}</T>
            </Card>
          ))}
          {ticket.status === "resolved" ? (
            <T color={colors.mutedForeground}>{t("support.resolvedNote")}</T>
          ) : (
            <View style={{ gap: 8 }}>
              <TextField label={t("support.reply")} value={reply} onChangeText={setReply} multiline />
              <Button label={t("support.sendReply")} icon="check" onPress={() => void send()} loading={sending} disabled={!reply.trim()} />
            </View>
          )}
        </>
      ) : null}
    </Screen>
  );
}
