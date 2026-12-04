import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useI18n } from "@/i18n";
import { useSync } from "@/lib/sync-provider";
import { colors } from "@/theme";
import { Icon, type IconName } from "./icon";
import { T } from "./ui";

const look: Record<ReturnType<typeof useSync>["status"], { icon: IconName; color: string }> = {
  syncing: { icon: "refresh", color: colors.accent },
  offline: { icon: "cloudOff", color: colors.mutedForeground },
  attention: { icon: "alert", color: colors.destructive },
  pending: { icon: "clock", color: colors.warning },
  online: { icon: "cloudCheck", color: colors.success },
};

/** Header chip that always shows whether work is on the server yet. Opens the Sync tab. */
export function SyncStatus() {
  const { t, tp } = useI18n();
  const sync = useSync();
  const { icon, color } = look[sync.status];
  const queued = sync.pending + sync.uploads;
  const label =
    sync.status === "attention"
      ? tp("sync.needsAttention", sync.rejected)
      : sync.status === "pending" || (sync.status === "offline" && queued > 0)
        ? tp("sync.waiting", queued)
        : t(`sync.status.${sync.status}`);
  return (
    <Pressable
      onPress={() => router.navigate("/sync")}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [st.chip, { borderColor: color }, pressed && { opacity: 0.7 }]}
    >
      <Icon name={icon} size={16} color={color} />
      <View>
        <T variant="caption" weight="medium" numberOfLines={1}>
          {label}
        </T>
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    minHeight: 36,
    marginRight: 12,
    backgroundColor: colors.card,
    maxWidth: 200,
  },
});
