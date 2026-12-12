import { useState } from "react";
import { View } from "react-native";
import { router, Stack } from "expo-router";
import { Banner, Button, Chip, Row, Screen, T, TextField } from "@/components/ui";
import { useI18n } from "@/i18n";
import { raiseTicket, TICKET_CATEGORIES } from "@/lib/support";

export default function NewTicket() {
  const { t, tx } = useI18n();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<string>("general");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (subject.trim().length < 3) e.subject = t("support.errors.subject");
    if (body.trim().length < 3) e.body = t("support.errors.body");
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    setFailed(null);
    try {
      const id = await raiseTicket({ subject: subject.trim(), body: body.trim(), category });
      router.replace({ pathname: "/support/[id]", params: { id } });
    } catch {
      setFailed(t("support.sendFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen footer={<Button label={t("support.send")} icon="check" onPress={() => void submit()} loading={saving} />}>
      <Stack.Screen options={{ title: t("support.new") }} />
      {failed ? <Banner tone="destructive" icon="cloudOff" title={failed} /> : null}
      <View style={{ gap: 8 }}>
        <T variant="label" weight="medium">
          {t("support.category")}
        </T>
        <Row style={{ flexWrap: "wrap" }}>
          {TICKET_CATEGORIES.map((c) => (
            <Chip key={c} label={tx(`support.categories.${c}`)} selected={category === c} onPress={() => setCategory(c)} />
          ))}
        </Row>
      </View>
      <TextField label={t("support.subject")} required value={subject} onChangeText={setSubject} error={errors.subject} />
      <TextField label={t("support.body")} required value={body} onChangeText={setBody} error={errors.body} multiline hint={t("support.bodyHint")} />
    </Screen>
  );
}
