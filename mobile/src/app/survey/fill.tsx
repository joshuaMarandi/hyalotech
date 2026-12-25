import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { router, Stack, useLocalSearchParams, usePreventRemove } from "expo-router";
import { QuestionInput } from "@/components/question-input";
import { ResponseAttachments, type NewFile } from "@/components/response-attachments";
import { Banner, Button, ConfirmModal, EmptyState, Row, SelectField, s as ui, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { capturePoint, type Point } from "@/lib/location";
import { currentVersion, getAssignment, getResponse, getVersion, listFarmers, newId, nowIso, saveResponse } from "@/lib/repo";
import {
  isVisible,
  localized,
  mediaPath,
  parseDefinition,
  validateAnswer,
  validateAnswers,
  type AnswerError,
  type Answers,
  type AnswerValue,
} from "@/lib/shared/survey-logic";
import type { ResponseAttachment } from "@/lib/shared/sync-contract";
import { colors } from "@/theme";

type Media = Record<string, { uri: string; contentType: string; path: string }>;

/**
 * Fills a survey one section per step, fully offline. Also used to correct
 * a response the reviewer sent back (?response=<client_uuid>).
 */
export default function FillSurvey() {
  const params = useLocalSearchParams<{ assignment?: string; survey?: string; farmer?: string; response?: string }>();
  const { t, tx, locale } = useI18n();

  // Everything below is read once: the screen works on its own copy until saved.
  const [setup] = useState(() => {
    const existing = params.response ? getResponse(params.response) : null;
    const assignment = existing?.assignment_id ? getAssignment(existing.assignment_id) : params.assignment ? getAssignment(params.assignment) : null;
    const surveyId = existing?.survey_id ?? params.survey ?? assignment?.survey_id ?? null;
    const version = existing ? getVersion(existing.version_id) : surveyId ? currentVersion(surveyId) : null;
    return {
      existing,
      assignment,
      version,
      clientUuid: existing?.client_uuid ?? newId(),
      startedAt: existing?.started_at ?? nowIso(),
      farmerFixed: Boolean(assignment?.farmer_id || existing?.farmer_key),
    };
  });
  const { existing, assignment, version, clientUuid } = setup;
  const def = useMemo(() => parseDefinition(version?.definition), [version]);

  const [answers, setAnswers] = useState<Answers>(() => ({ ...(existing?.answers ?? {}) }));
  const [media, setMedia] = useState<Media>({});
  const [attachments, setAttachments] = useState<ResponseAttachment[]>(() => existing?.attachments ?? []);
  const [files, setFiles] = useState<NewFile[]>([]);
  const [farmerKey, setFarmerKey] = useState<string | null>(existing?.farmer_key ?? params.farmer ?? assignment?.farmer_id ?? null);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, AnswerError>>({});
  const [dirty, setDirty] = useState(false);
  const [leave, setLeave] = useState<null | (() => void)>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [gps, setGps] = useState<Point | null>(existing?.lat != null && existing.lng != null ? { lat: existing.lat, lng: existing.lng, accuracy: existing.gps_accuracy_m } : null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  // Where the interview took place: captured quietly at the start, if allowed.
  useEffect(() => {
    if (gps) return;
    void capturePoint().then((r) => "point" in r && setGps(r.point));
  }, [gps]);

  usePreventRemove(dirty, ({ repeat }) => setLeave(() => repeat));

  const sections = def.sections.filter((s) => s.questions.some((q) => isVisible(def, q, answers)));
  const current = sections[Math.min(step, sections.length - 1)];
  const farmers = useMemo(() => (setup.farmerFixed ? [] : listFarmers()), [setup.farmerFixed]);

  if (!version || def.sections.length === 0) {
    return <EmptyState icon="clipboard" title={t("fill.unavailable")} text={t("fill.unavailableText")} />;
  }
  if (existing?.validation_status === "valid") {
    return <EmptyState icon="check" title={t("fill.alreadyValid")} />;
  }

  const set = (id: string, v: AnswerValue | undefined) => {
    setDirty(true);
    setAnswers((a) => ({ ...a, [id]: v }));
    setErrors((e) => {
      if (!e[id]) return e;
      const { [id]: _drop, ...rest } = e;
      return rest;
    });
  };

  const setMediaFor = (id: string, type: "photo" | "signature", uri: string) => {
    const ext = type === "signature" ? "png" : "jpg";
    const path = mediaPath(clientUuid, id, ext);
    setMedia((m) => ({ ...m, [id]: { uri, contentType: type === "signature" ? "image/png" : "image/jpeg", path } }));
    set(id, path);
  };

  const sectionErrors = (index: number) => {
    const sec = sections[index];
    const out: Record<string, AnswerError> = {};
    for (const q of sec?.questions ?? []) {
      if (!isVisible(def, q, answers)) continue;
      const e = validateAnswer(q, answers[q.id]);
      if (e) out[q.id] = e;
    }
    return out;
  };

  const next = () => {
    const errs = sectionErrors(step);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    if (step < sections.length - 1) {
      setStep(step + 1);
      scroll.current?.scrollTo({ y: 0, animated: false });
    } else {
      setConfirmSubmit(true);
    }
  };

  const submit = () => {
    setConfirmSubmit(false);
    const check = validateAnswers(def, answers);
    if (Object.keys(check.errors).length) {
      setErrors(check.errors);
      const first = sections.findIndex((s) => s.questions.some((q) => check.errors[q.id]));
      if (first >= 0) setStep(first);
      return;
    }
    const keptMedia: Media = Object.fromEntries(Object.entries(media).filter(([id]) => check.cleaned[id] !== undefined));
    saveResponse(
      {
        client_uuid: clientUuid,
        survey_id: version.survey_id,
        version_id: version.version_id,
        assignment_id: assignment?.id ?? existing?.assignment_id ?? null,
        farmer_key: farmerKey,
        farm_key: existing?.farm_key ?? null,
        answers: check.cleaned,
        lat: gps?.lat ?? null,
        lng: gps?.lng ?? null,
        gps_accuracy_m: gps?.accuracy ?? null,
        started_at: setup.startedAt,
        attachments,
      },
      keptMedia,
      files,
    );
    setDirty(false);
    // Leave after the guard has been switched off.
    setTimeout(() => router.back(), 0);
  };

  const title = localized(version.title, version.title_sw ?? undefined, locale);
  const errorCount = Object.keys(errors).length;

  return (
    <View style={ui.screen}>
      <Stack.Screen options={{ title }} />
      <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
        <Row>
          <T variant="caption" color={colors.mutedForeground} style={{ flex: 1 }}>
            {t("fill.step", { step: step + 1, total: sections.length })}
          </T>
          {gps ? (
            <T variant="caption" color={colors.mutedForeground}>
              {t("fill.gpsRecorded")}
            </T>
          ) : null}
        </Row>
        <View style={{ height: 6, backgroundColor: colors.muted, borderRadius: 3, overflow: "hidden" }}>
          <View style={{ width: `${((step + 1) / Math.max(sections.length, 1)) * 100}%`, height: 6, backgroundColor: colors.accent }} />
        </View>
      </View>

      <ScrollView ref={scroll} contentContainerStyle={ui.screenContent} keyboardShouldPersistTaps="handled">
        {existing?.validation_status === "needs_correction" ? (
          <Banner tone="destructive" title={t("fill.correctionTitle")} text={existing.review_note ?? undefined} />
        ) : null}
        {step === 0 && !setup.farmerFixed ? (
          <SelectField
            label={t("fill.farmer")}
            value={farmerKey}
            options={farmers.map((f) => ({ value: f.key, label: f.full_name, hint: [f.farmer_code, f.village_name].filter(Boolean).join("  |  ") }))}
            onChange={(v) => {
              setDirty(true);
              setFarmerKey(v);
            }}
            hint={t("fill.farmerHint")}
          />
        ) : null}
        {current ? <T variant="title">{localized(current.title, current.title_sw, locale)}</T> : null}
        {errorCount > 0 ? <Banner tone="destructive" title={t("fill.fixErrors", { count: errorCount })} /> : null}
        {current?.questions
          .filter((q) => isVisible(def, q, answers))
          .map((q) => (
            <QuestionInput
              key={q.id}
              question={q}
              value={answers[q.id]}
              onChange={(v) => set(q.id, v)}
              error={errors[q.id] ? tx(`answerErrors.${errors[q.id]}`, { min: q.min ?? "", max: q.max ?? "" }) : undefined}
              localUri={media[q.id]?.uri ?? null}
              onMedia={(uri) => setMediaFor(q.id, q.type === "signature" ? "signature" : "photo", uri)}
            />
          ))}
        {step === sections.length - 1 ? (
          <ResponseAttachments
            clientUuid={clientUuid}
            list={attachments}
            files={files}
            onChange={(list, next) => {
              setDirty(true);
              setAttachments(list);
              setFiles(next);
            }}
          />
        ) : null}
      </ScrollView>

      <View style={[ui.footer, { flexDirection: "row" }]}>
        <Button variant="outline" label={t("fill.back")} icon="chevronLeft" onPress={() => setStep(Math.max(0, step - 1))} disabled={step === 0} style={{ flex: 1 }} />
        <Button label={step < sections.length - 1 ? t("fill.next") : t("fill.submit")} onPress={next} style={{ flex: 1 }} />
      </View>

      <ConfirmModal
        open={confirmSubmit}
        title={t("fill.submitTitle")}
        message={t("fill.submitText")}
        confirmLabel={t("fill.submit")}
        onCancel={() => setConfirmSubmit(false)}
        onConfirm={submit}
      />
      <ConfirmModal
        open={leave !== null}
        title={t("fill.leaveTitle")}
        message={t("fill.leaveText")}
        confirmLabel={t("fill.leave")}
        destructive
        onCancel={() => setLeave(null)}
        onConfirm={() => {
          const go = leave;
          setLeave(null);
          setDirty(false);
          setTimeout(() => go?.(), 0);
        }}
      />
    </View>
  );
}
