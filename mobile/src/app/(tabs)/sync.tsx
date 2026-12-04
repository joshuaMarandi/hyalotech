import { useState } from "react";
import { View } from "react-native";
import { Icon } from "@/components/icon";
import { Badge, Button, Card, ConfirmModal, InfoRow, Row, Screen, SectionTitle, T, type Tone } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatDateTime } from "@/lib/format";
import { clearNotices, getFarm, getFarmer, notices, rejectedItems, retryItem, discardItem, useLocal, type RejectedItem } from "@/lib/repo";
import { useSync } from "@/lib/sync-provider";
import { colors } from "@/theme";

const statusTone: Record<ReturnType<typeof useSync>["status"], Tone> = {
  syncing: "info",
  offline: "neutral",
  attention: "destructive",
  pending: "warning",
  online: "success",
};

/** A readable name for a queued change, without opening the record. */
function describe(item: RejectedItem["item"], fallback: string): string {
  if (item.table === "farmers") {
    if (item.op === "insert") return item.payload.full_name;
    return (item.payload.full_name ?? getFarmer(item.target.id ?? item.target.client_uuid ?? "")?.full_name) || fallback;
  }
  if (item.table === "farm_plots" && item.op === "update") {
    const farm = getFarm(item.target.id ?? item.target.client_uuid ?? "");
    return farm?.name || farm?.farm_code || fallback;
  }
  if (item.table === "farm_plots" && item.op === "insert") return item.payload.name || fallback;
  return fallback;
}

export default function SyncScreen() {
  const { t, tx, locale } = useI18n();
  const sync = useSync();
  const rejected = useLocal(rejectedItems);
  const notes = useLocal(notices);
  const [discard, setDiscard] = useState<RejectedItem | null>(null);

  return (
    <Screen>
      <Card>
        <Row>
          <T variant="title" style={{ flex: 1 }}>
            {t("sync.title")}
          </T>
          <Badge label={tx(`sync.status.${sync.status}`)} tone={statusTone[sync.status]} />
        </Row>
        <InfoRow label={t("sync.lastSync")} value={sync.lastSync ? formatDateTime(sync.lastSync, locale) : t("sync.never")} />
        <Row gap={24}>
          <InfoRow label={t("sync.pendingChanges")} value={sync.pending} />
          <InfoRow label={t("sync.pendingPhotos")} value={sync.uploads} />
        </Row>
        {sync.lastError && sync.lastError !== "offline" ? (
          <T color={colors.destructive}>{tx(`sync.errors.${sync.lastError}`)}</T>
        ) : null}
        {!sync.online ? <T color={colors.mutedForeground}>{t("sync.offlineText")}</T> : null}
        <Button icon="refresh" label={t("sync.syncNow")} onPress={() => void sync.syncNow()} loading={sync.syncing} disabled={!sync.online} />
      </Card>

      <SectionTitle>{t("sync.attentionTitle")}</SectionTitle>
      {rejected.length === 0 ? (
        <Row>
          <Icon name="check" color={colors.success} />
          <T color={colors.mutedForeground}>{t("sync.nothingRejected")}</T>
        </Row>
      ) : (
        rejected.map((r) => {
          const what = tx(`sync.tables.${r.item.table}`);
          return (
            <Card key={r.seq}>
              <Row style={{ alignItems: "flex-start" }}>
                <Icon name="alert" color={colors.destructive} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T variant="label" weight="semibold">
                    {describe(r.item, what)}
                  </T>
                  <T variant="caption" color={colors.mutedForeground}>
                    {`${what}  |  ${tx(`sync.ops.${r.item.op}`)}`}
                  </T>
                </View>
              </Row>
              <T>{r.error ? tx(`sync.rejectCodes.${r.error.code}`) : t("sync.rejectCodes.server_error")}</T>
              {r.error?.fields
                ? Object.entries(r.error.fields).map(([field, code]) => (
                    <T key={field} variant="caption" color={colors.destructive}>
                      {`${field}: ${code}`}
                    </T>
                  ))
                : null}
              {r.error?.message && r.error.code !== "validation" ? (
                <T variant="caption" color={colors.mutedForeground}>
                  {r.error.message}
                </T>
              ) : null}
              <Row>
                <Button variant="outline" icon="refresh" label={t("sync.retry")} onPress={() => retryItem(r.seq)} style={{ flex: 1 }} />
                <Button variant="ghost" icon="trash" label={t("sync.discard")} onPress={() => setDiscard(r)} style={{ flex: 1 }} />
              </Row>
            </Card>
          );
        })
      )}

      {notes.length ? (
        <>
          <SectionTitle action={<Button variant="ghost" label={t("common.clear")} onPress={clearNotices} />}>{t("sync.noticesTitle")}</SectionTitle>
          {notes.map((n) => (
            <Card key={n.id}>
              <T>{n.message}</T>
              <T variant="caption" color={colors.mutedForeground}>
                {formatDateTime(n.created_at, locale)}
              </T>
            </Card>
          ))}
        </>
      ) : null}

      <ConfirmModal
        open={discard !== null}
        title={t("sync.discardTitle")}
        message={discard?.item.op === "insert" ? t("sync.discardInsertText") : t("sync.discardText")}
        confirmLabel={t("sync.discard")}
        destructive
        onCancel={() => setDiscard(null)}
        onConfirm={() => {
          if (discard) discardItem(discard.seq);
          setDiscard(null);
        }}
      />
    </Screen>
  );
}
