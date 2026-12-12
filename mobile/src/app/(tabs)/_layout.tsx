import type { ColorValue } from "react-native";
import { Tabs } from "expo-router";
import { Icon, type IconName } from "@/components/icon";
import { SyncStatus } from "@/components/sync-status";
import { font } from "@/components/ui";
import { useI18n } from "@/i18n";
import { useSession } from "@/lib/session";
import { useSync } from "@/lib/sync-provider";
import { colors, minTouchTarget } from "@/theme";

const tabIcon =
  (name: IconName) =>
  ({ color }: { color: ColorValue }) => <Icon name={name} color={typeof color === "string" ? color : colors.mutedForeground} />;

export default function TabsLayout() {
  const { t } = useI18n();
  const { rejected } = useSync();
  const { profile } = useSession();
  const farmer = profile?.role_key === "farmer";
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.primary },
        headerTintColor: colors.primaryForeground,
        headerTitleStyle: { fontFamily: font.semibold },
        headerRight: () => <SyncStatus />,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarLabelStyle: { fontFamily: font.medium, fontSize: 12 },
        tabBarStyle: { minHeight: minTouchTarget + 16, borderTopColor: colors.border },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: farmer ? t("home.title") : t("tabs.assignments"), tabBarIcon: tabIcon(farmer ? "sprout" : "clipboard") }} />
      <Tabs.Screen name="farmers" options={{ title: t("tabs.farmers"), tabBarIcon: tabIcon("users") }} />
      <Tabs.Screen name="crops" options={{ title: t("tabs.crops"), tabBarIcon: tabIcon("sprout") }} />
      <Tabs.Screen
        name="sync"
        options={{
          title: t("tabs.sync"),
          tabBarIcon: tabIcon("refresh"),
          tabBarBadge: rejected > 0 ? rejected : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.destructive },
        }}
      />
      <Tabs.Screen name="more" options={{ title: t("tabs.more"), tabBarIcon: tabIcon("menu") }} />
    </Tabs>
  );
}
