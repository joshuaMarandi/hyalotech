import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { useI18n } from "@/i18n";
import { pickPhoto, takePhoto } from "@/lib/media";
import type { ResponseAttachment } from "@/lib/shared/sync-contract";
import { colors, radius } from "@/theme";
import { Button, FieldShell, Row, T } from "./ui";

export type NewFile = { uri: string; contentType: string; path: string };

/** Supporting photos for a survey response. Files stay on the phone until they upload. */
export function ResponseAttachments({
  clientUuid,
  list,
  files,
  onChange,
}: {
  clientUuid: string;
  list: ResponseAttachment[];
  files: NewFile[];
  onChange: (list: ResponseAttachment[], files: NewFile[]) => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const add = async (from: "camera" | "gallery") => {
    setBusy(true);
    setProblem(null);
    try {
      const r = from === "camera" ? await takePhoto() : await pickPhoto();
      if ("error" in r) {
        if (r.error === "permission") setProblem(t(from === "camera" ? "question.cameraPermission" : "attachments.galleryPermission"));
        return;
      }
      const name = `photo-${list.length + 1}-${Date.now().toString(36)}.jpg`;
      const path = `${clientUuid}/${name}`;
      onChange([...list, { path, name, mime: "image/jpeg" }], [...files, { uri: r.uri, contentType: "image/jpeg", path }]);
    } finally {
      setBusy(false);
    }
  };

  const remove = (path: string) =>
    onChange(
      list.filter((a) => a.path !== path),
      files.filter((f) => f.path !== path),
    );

  return (
    <FieldShell label={t("attachments.title")} hint={t("attachments.hint")} error={problem ?? undefined}>
      <View style={{ gap: 8 }}>
        {list.map((a) => {
          const local = files.find((f) => f.path === a.path);
          return (
            <Row key={a.path} style={st.item}>
              {local ? <Image source={{ uri: local.uri }} style={st.thumb} accessibilityIgnoresInvertColors /> : null}
              <T style={{ flex: 1 }} numberOfLines={1}>
                {a.name}
              </T>
              <Button variant="ghost" icon="trash" label={t("attachments.remove")} onPress={() => remove(a.path)} />
            </Row>
          );
        })}
        {list.length < 20 ? (
          <Row style={{ flexWrap: "wrap" }}>
            <Button variant="outline" icon="camera" label={t("attachments.camera")} loading={busy} onPress={() => void add("camera")} />
            <Button variant="outline" icon="plus" label={t("attachments.gallery")} disabled={busy} onPress={() => void add("gallery")} />
          </Row>
        ) : null}
      </View>
    </FieldShell>
  );
}

const st = StyleSheet.create({
  item: { padding: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius, backgroundColor: colors.card },
  thumb: { width: 48, height: 48, borderRadius: radius, backgroundColor: colors.muted },
});
