import { useState } from "react";
import { View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Icon } from "@/components/icon";
import { assignmentTone, farmerName, responseTone, surveyTitle } from "@/components/labels";
import { Badge, Banner, Button, Card, ConfirmModal, EmptyState, InfoRow, Row, Screen, SectionTitle, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { formatDate, formatDateTime } from "@/lib/format";
import { currentVersion, getAssignment, listResponses, setAssignmentStatus, useLocal } from "@/lib/repo";
import { colors } from "@/theme";

export default function AssignmentDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, tx, locale } = useI18n();
  const a = useLocal(() => getAssignment(id), [id]);
  const responses = useLocal(() => listResponses({ assignmentId: id }), [id]);
  const [confirmDone, setConfirmDone] = useState(false);

  if (!a) return <EmptyState icon="clipboard" title={t("assignments.notFound")} />;

  const title = a.kind === "visit" ? t("assignments.visit") : (surveyTitle(a.survey_id, locale) ?? t("assignments.surveyMissing"));
  const farmer = farmerName(a.farmer_id);
  const version = a.survey_id ? currentVersion(a.survey_id) : null;
  const closed = version?.status === "closed";
  const canAdd = a.kind === "survey" && version && !closed && !(a.farmer_id && responses.length > 0);
  const startNew = () =>
    router.push({ pathname: "/survey/fill", params: { assignment: a.id, survey: a.survey_id ?? "", ...(a.farmer_id ? { farmer: a.farmer_id } : {}) } });

  return (
    <Screen
      footer={
        canAdd ? (
          <Button icon="plus" label={t("assignments.newResponse")} onPress={startNew} />
        ) : a.kind === "visit" && a.status !== "completed" ? (
          <Button icon="check" label={t("assignments.markVisited")} onPress={() => setConfirmDone(true)} />
        ) : undefined
      }
    >
      <Stack.Screen options={{ title }} />
      <Card>
        <T variant="title">{title}</T>
        <Row style={{ flexWrap: "wrap" }}>
          <Badge label={tx(`assignments.status.${a.status}`)} tone={assignmentTone[a.status]} />
        </Row>
        {farmer ? <InfoRow label={t("assignments.farmer")} value={farmer} /> : null}
        {a.due_on ? <InfoRow label={t("assignments.dueOn")} value={formatDate(a.due_on, locale)} /> : null}
        {a.target_count ? <InfoRow label={t("assignments.target")} value={t("assignments.progress", { done: a.response_count, target: a.target_count })} /> : null}
        {a.notes ? <InfoRow label={t("assignments.notes")} value={a.notes} /> : null}
        {a.farmer_id ? (
          <Button variant="outline" icon="user" label={t("assignments.openFarmer")} onPress={() => router.push({ pathname: "/farmer/[key]", params: { key: a.farmer_id ?? "" } })} />
        ) : null}
      </Card>

      {a.kind === "survey" && !version ? <Banner tone="warning" title={t("assignments.surveyMissing")} text={t("assignments.surveyMissingText")} /> : null}
      {closed ? <Banner tone="warning" title={t("assignments.surveyClosed")} /> : null}

      {a.kind === "survey" ? (
        <>
          <SectionTitle>{t("assignments.myResponses")}</SectionTitle>
          {responses.length === 0 ? (
            <T color={colors.mutedForeground}>{t("assignments.noResponses")}</T>
          ) : (
            responses.map((r) => (
              <Card
                key={r.client_uuid}
                onPress={
                  r.validation_status === "valid"
                    ? undefined
                    : () => router.push({ pathname: "/survey/fill", params: { response: r.client_uuid } })
                }
              >
                <Row>
                  <View style={{ flex: 1, gap: 4 }}>
                    <T variant="label">{farmerName(r.farmer_key) ?? formatDateTime(r.submitted_at, locale)}</T>
                    <T variant="caption" color={colors.mutedForeground}>
                      {formatDateTime(r.submitted_at, locale)}
                    </T>
                  </View>
                  <Badge label={tx(`responses.status.${r.validation_status}`)} tone={responseTone[r.validation_status]} />
                  {r.pending ? <Icon name="clock" size={18} color={colors.warning} /> : null}
                </Row>
                {r.validation_status === "needs_correction" && r.review_note ? (
                  <T variant="caption" color={colors.destructive}>
                    {t("responses.reviewNote", { note: r.review_note })}
                  </T>
                ) : null}
              </Card>
            ))
          )}
        </>
      ) : null}

      <ConfirmModal
        open={confirmDone}
        title={t("assignments.markVisitedTitle")}
        message={t("assignments.markVisitedText")}
        confirmLabel={t("assignments.markVisited")}
        onCancel={() => setConfirmDone(false)}
        onConfirm={() => {
          setAssignmentStatus(a.id, "completed");
          setConfirmDone(false);
        }}
      />
    </Screen>
  );
}
