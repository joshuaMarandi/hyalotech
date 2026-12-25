import { useState } from "react";
import { Image, Pressable, StyleSheet, TextInput, View } from "react-native";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { useI18n } from "@/i18n";
import { capturePoint } from "@/lib/location";
import { takePhoto } from "@/lib/media";
import {
  choiceList,
  localized,
  RATING_DEFAULT_MAX,
  TABLE_DEFAULT_MAX_ROWS,
  tableRows,
  type AnswerValue,
  type GpsValue,
  type Question,
  type TableCell,
  type TableColumn,
  type TableRow,
} from "@/lib/shared/survey-logic";
import { colors, minTouchTarget, radius } from "@/theme";
import { Icon } from "./icon";
import { SignaturePad } from "./signature-pad";
import { Button, Chip, FieldShell, Row, s as ui, T } from "./ui";

type Props = {
  question: Question;
  value: AnswerValue | undefined;
  onChange: (v: AnswerValue | undefined) => void;
  error?: string;
  /** Local file of a photo or signature answer */
  localUri?: string | null;
  onMedia?: (uri: string) => void;
};

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** One survey question, rendered by type with large touch targets. */
export function QuestionInput({ question: q, value, onChange, error, localUri, onMedia }: Props) {
  const { t, tx, locale } = useI18n();
  const label = localized(q.label, q.label_sw, locale);
  const help = q.help ? localized(q.help, q.help_sw, locale) : undefined;
  const [busy, setBusy] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const optionLabel = (o: { label: string; label_sw?: string }) => localized(o.label, o.label_sw, locale);

  let body: React.ReactNode;
  switch (q.type) {
    case "text":
      body = (
        <TextInput
          value={typeof value === "string" ? value : ""}
          onChangeText={(v) => onChange(v === "" ? undefined : v)}
          multiline
          maxLength={q.max}
          accessibilityLabel={label}
          placeholderTextColor={colors.mutedForeground}
          style={[ui.input, ui.inputMultiline, error ? ui.inputError : null]}
        />
      );
      break;
    case "number":
      body = <NumberInput label={label} value={typeof value === "number" ? value : undefined} onChange={onChange} error={Boolean(error)} />;
      break;
    case "single_choice":
      body = (
        <View style={{ gap: 8 }}>
          {(q.options ?? []).map((o) => (
            <OptionRow key={o.value} label={optionLabel(o)} selected={value === o.value} kind="radio" onPress={() => onChange(value === o.value ? undefined : o.value)} />
          ))}
        </View>
      );
      break;
    case "multiple_choice": {
      const list = choiceList(value);
      body = (
        <View style={{ gap: 8 }}>
          {(q.options ?? []).map((o) => {
            const on = list.includes(o.value);
            return (
              <OptionRow
                key={o.value}
                label={optionLabel(o)}
                selected={on}
                kind="checkbox"
                onPress={() => {
                  const next = on ? list.filter((x) => x !== o.value) : [...list, o.value];
                  onChange(next.length ? next : undefined);
                }}
              />
            );
          })}
        </View>
      );
      break;
    }
    case "yes_no":
      body = (
        <Row>
          <Chip label={t("common.yes")} selected={value === true} onPress={() => onChange(value === true ? undefined : true)} />
          <Chip label={t("common.no")} selected={value === false} onPress={() => onChange(value === false ? undefined : false)} />
        </Row>
      );
      break;
    case "rating": {
      const max = q.max ?? RATING_DEFAULT_MAX;
      body = (
        <Row gap={4} style={{ flexWrap: "wrap" }}>
          {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
            const on = typeof value === "number" && n <= value;
            return (
              <Pressable
                key={n}
                onPress={() => onChange(value === n ? undefined : n)}
                accessibilityRole="radio"
                accessibilityLabel={`${n} / ${max}`}
                accessibilityState={{ selected: value === n }}
                style={st.star}
              >
                <Icon name="star" size={30} color={on ? colors.warning : colors.mutedForeground} filled={on} />
              </Pressable>
            );
          })}
          {typeof value === "number" ? <T color={colors.mutedForeground}>{`${value} / ${max}`}</T> : null}
        </Row>
      );
      break;
    }
    case "date":
      body = (
        <Row>
          <Pressable
            onPress={() =>
              DateTimePickerAndroid.open({
                value: typeof value === "string" && value ? new Date(`${value}T12:00:00`) : new Date(),
                mode: "date",
                onChange: (event, date) => event.type === "set" && date && onChange(isoDate(date)),
              })
            }
            style={[ui.input, ui.select, { flex: 1 }, error ? ui.inputError : null]}
            accessibilityRole="button"
            accessibilityLabel={label}
          >
            <Icon name="clock" size={20} color={colors.mutedForeground} />
            <T color={value ? colors.foreground : colors.mutedForeground}>{typeof value === "string" && value ? value : t("question.pickDate")}</T>
          </Pressable>
          {value ? <Button variant="ghost" label={t("common.clear")} onPress={() => onChange(undefined)} /> : null}
        </Row>
      );
      break;
    case "gps": {
      const gps = value && typeof value === "object" && !Array.isArray(value) ? (value as GpsValue) : null;
      body = (
        <View style={{ gap: 8 }}>
          {gps ? (
            <T>
              {`${gps.lat.toFixed(6)}, ${gps.lng.toFixed(6)}`}
              {gps.accuracy != null ? <T color={colors.mutedForeground}>{`  ${t("question.accuracy", { m: gps.accuracy })}`}</T> : null}
            </T>
          ) : null}
          <Button
            variant="outline"
            icon="mapPin"
            label={gps ? t("question.recaptureGps") : t("question.captureGps")}
            loading={busy}
            onPress={async () => {
              setBusy(true);
              setMediaError(null);
              const r = await capturePoint();
              setBusy(false);
              if ("error" in r) return setMediaError(t(`location.${r.error}`));
              onChange({ lat: r.point.lat, lng: r.point.lng, ...(r.point.accuracy != null ? { accuracy: r.point.accuracy } : {}) });
            }}
          />
        </View>
      );
      break;
    }
    case "photo":
      body = (
        <View style={{ gap: 8 }}>
          {localUri ? <Image source={{ uri: localUri }} style={st.photo} accessibilityLabel={label} /> : value ? <T color={colors.mutedForeground}>{t("question.photoOnServer")}</T> : null}
          <Button
            variant="outline"
            icon="camera"
            label={value ? t("question.retakePhoto") : t("question.takePhoto")}
            loading={busy}
            onPress={async () => {
              setBusy(true);
              setMediaError(null);
              try {
                const r = await takePhoto();
                if ("uri" in r) onMedia?.(r.uri);
                else if (r.error === "permission") setMediaError(t("question.cameraPermission"));
              } finally {
                setBusy(false);
              }
            }}
          />
        </View>
      );
      break;
    case "signature":
      body = signing ? (
        <SignaturePad
          onCancel={() => setSigning(false)}
          onSave={(uri) => {
            setSigning(false);
            onMedia?.(uri);
          }}
        />
      ) : (
        <View style={{ gap: 8 }}>
          {localUri ? <Image source={{ uri: localUri }} style={st.signature} resizeMode="contain" accessibilityLabel={label} /> : value ? <T color={colors.mutedForeground}>{t("question.signatureOnServer")}</T> : null}
          <Button variant="outline" icon="pen" label={value ? t("question.signAgain") : t("question.sign")} onPress={() => setSigning(true)} />
        </View>
      );
      break;
    case "table":
      body = <TableInput question={q} value={value} onChange={onChange} />;
      break;
    default:
      body = null;
  }

  return (
    <FieldShell label={label} required={q.required} error={error ?? mediaError ?? undefined} hint={help}>
      {body}
      {error === undefined && q.type === "number" && (q.min !== undefined || q.max !== undefined) ? (
        <T variant="caption" color={colors.mutedForeground}>
          {tx("question.range", { min: q.min ?? "-", max: q.max ?? "-" })}
        </T>
      ) : null}
    </FieldShell>
  );
}

/** Table question: one card per row, one field per column, so it fits a phone screen. */
function TableInput({ question: q, value, onChange }: { question: Question; value: AnswerValue | undefined; onChange: (v: AnswerValue | undefined) => void }) {
  const { t, locale } = useI18n();
  const rows = tableRows(value);
  const max = q.max ?? TABLE_DEFAULT_MAX_ROWS;
  const setRows = (next: TableRow[]) => onChange(next.length ? next : undefined);
  const setCell = (i: number, col: string, v: TableCell | undefined) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, [col]: v === undefined ? null : v } : r)));
  return (
    <View style={{ gap: 10 }}>
      {rows.map((row, i) => (
        <View key={i} style={st.tableRow}>
          <Row style={{ justifyContent: "space-between" }}>
            <T weight="medium">{t("question.rowN", { n: i + 1 })}</T>
            <Button variant="ghost" icon="trash" label={t("question.removeRow")} onPress={() => setRows(rows.filter((_, j) => j !== i))} />
          </Row>
          {(q.columns ?? []).map((c) => (
            <CellInput key={c.id} column={c} label={localized(c.label, c.label_sw, locale)} value={row[c.id]} onChange={(v) => setCell(i, c.id, v)} />
          ))}
        </View>
      ))}
      {rows.length < max ? <Button variant="outline" icon="plus" label={t("question.addRow")} onPress={() => setRows([...rows, {}])} /> : null}
    </View>
  );
}

function CellInput({ column: c, label, value, onChange }: { column: TableColumn; label: string; value: TableCell | undefined; onChange: (v: TableCell | undefined) => void }) {
  const { t, locale } = useI18n();
  let input: React.ReactNode;
  switch (c.type) {
    case "number":
      input = <NumberInput label={label} value={typeof value === "number" ? value : undefined} onChange={(v) => onChange(v as TableCell | undefined)} error={false} />;
      break;
    case "yes_no":
      input = (
        <Row>
          <Chip label={t("common.yes")} selected={value === true} onPress={() => onChange(value === true ? undefined : true)} />
          <Chip label={t("common.no")} selected={value === false} onPress={() => onChange(value === false ? undefined : false)} />
        </Row>
      );
      break;
    case "single_choice":
      input = (
        <Row style={{ flexWrap: "wrap" }}>
          {(c.options ?? []).map((o) => (
            <Chip key={o.value} label={localized(o.label, o.label_sw, locale)} selected={value === o.value} onPress={() => onChange(value === o.value ? undefined : o.value)} />
          ))}
        </Row>
      );
      break;
    case "date":
      input = (
        <Pressable
          onPress={() =>
            DateTimePickerAndroid.open({
              value: typeof value === "string" && value ? new Date(`${value}T12:00:00`) : new Date(),
              mode: "date",
              onChange: (event, date) => event.type === "set" && date && onChange(isoDate(date)),
            })
          }
          style={[ui.input, ui.select]}
          accessibilityRole="button"
          accessibilityLabel={label}
        >
          <Icon name="clock" size={20} color={colors.mutedForeground} />
          <T color={value ? colors.foreground : colors.mutedForeground}>{typeof value === "string" && value ? value : t("question.pickDate")}</T>
        </Pressable>
      );
      break;
    default:
      input = (
        <TextInput
          value={typeof value === "string" ? value : ""}
          onChangeText={(v) => onChange(v === "" ? undefined : v)}
          maxLength={500}
          accessibilityLabel={label}
          style={ui.input}
        />
      );
  }
  return (
    <View style={{ gap: 4 }}>
      <T variant="caption" color={colors.mutedForeground}>
        {label}
        {c.required ? <T variant="caption" color={colors.destructive}> *</T> : null}
      </T>
      {input}
    </View>
  );
}

function NumberInput({ label, value, onChange, error }: { label: string; value: number | undefined; onChange: (v: AnswerValue | undefined) => void; error: boolean }) {
  // Keep the typed text, so "1." or "-" are not lost while typing.
  const [text, setText] = useState(value === undefined ? "" : String(value));
  return (
    <TextInput
      value={text}
      onChangeText={(v) => {
        const clean = v.replace(",", ".");
        setText(clean);
        const n = Number(clean);
        // Unparseable text is kept as a string so validation reports it.
        onChange(clean.trim() === "" ? undefined : Number.isFinite(n) ? n : clean);
      }}
      keyboardType="decimal-pad"
      accessibilityLabel={label}
      style={[ui.input, error ? ui.inputError : null]}
    />
  );
}

function OptionRow({ label, selected, kind, onPress }: { label: string; selected: boolean; kind: "radio" | "checkbox"; onPress: () => void }) {
  const icon = kind === "radio" ? (selected ? "circleDot" : "circle") : selected ? "checkSquare" : "square";
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={kind}
      accessibilityState={{ checked: selected }}
      style={({ pressed }) => [st.option, selected && st.optionSelected, pressed && ui.pressed]}
    >
      <Icon name={icon} color={selected ? colors.accent : colors.mutedForeground} />
      <T style={{ flex: 1 }} weight={selected ? "medium" : "regular"}>
        {label}
      </T>
    </Pressable>
  );
}

const st = StyleSheet.create({
  option: {
    minHeight: minTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.card,
  },
  optionSelected: { borderColor: colors.accent, borderWidth: 2 },
  star: { width: minTouchTarget, height: minTouchTarget, alignItems: "center", justifyContent: "center" },
  tableRow: { gap: 8, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: radius, backgroundColor: colors.card },
  photo: { width: "100%", aspectRatio: 4 / 3, borderRadius: radius, backgroundColor: colors.muted },
  signature: { width: "100%", height: 140, borderRadius: radius, borderWidth: 1, borderColor: colors.border, backgroundColor: "#FFFFFF" },
});
