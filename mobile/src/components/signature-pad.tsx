import { useRef, useState } from "react";
import { PanResponder, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { captureRef } from "react-native-view-shot";
import { useI18n } from "@/i18n";
import { keepFile } from "@/lib/media";
import { colors, radius } from "@/theme";
import { Button, Row } from "./ui";

/**
 * Finger signature. Strokes are drawn as SVG paths and saved as a PNG file
 * that is uploaded with the response.
 */
export function SignaturePad({ onSave, onCancel }: { onSave: (uri: string) => void; onCancel: () => void }) {
  const { t } = useI18n();
  const [paths, setPaths] = useState<string[]>([]);
  const current = useRef<string>("");
  const [, force] = useState(0);
  const canvas = useRef<React.ComponentRef<typeof View>>(null);
  const [saving, setSaving] = useState(false);

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        const { locationX: x, locationY: y } = e.nativeEvent;
        current.current = `M${x.toFixed(1)},${y.toFixed(1)}`;
        force((n) => n + 1);
      },
      onPanResponderMove: (e) => {
        const { locationX: x, locationY: y } = e.nativeEvent;
        current.current += ` L${x.toFixed(1)},${y.toFixed(1)}`;
        force((n) => n + 1);
      },
      onPanResponderRelease: () => {
        const done = current.current;
        current.current = "";
        if (done) setPaths((p) => [...p, done]);
      },
    }),
  ).current;

  const save = async () => {
    if (!canvas.current || paths.length === 0) return;
    setSaving(true);
    try {
      const tmp = await captureRef(canvas, { format: "png", quality: 1, result: "tmpfile" });
      onSave(keepFile(tmp, "png"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <View ref={canvas} collapsable={false} style={st.canvas} {...responder.panHandlers}>
        <Svg width="100%" height="100%">
          {[...paths, current.current].filter(Boolean).map((d, i) => (
            <Path key={i} d={d} stroke={colors.foreground} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </Svg>
      </View>
      <Row>
        <Button variant="ghost" label={t("common.cancel")} onPress={onCancel} />
        <View style={{ flex: 1 }} />
        <Button variant="outline" icon="undo" label={t("signature.clear")} onPress={() => setPaths([])} disabled={paths.length === 0} />
        <Button label={t("common.save")} onPress={() => void save()} loading={saving} disabled={paths.length === 0} />
      </Row>
    </View>
  );
}

const st = StyleSheet.create({
  canvas: { height: 220, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: colors.border, borderRadius: radius, overflow: "hidden" },
});
