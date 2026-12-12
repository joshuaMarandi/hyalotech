import { useEffect } from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
// Per-weight imports: the package index would bundle all 18 font files.
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { EmptyState, font } from "@/components/ui";
import { I18nProvider, useI18n } from "@/i18n";
import { envReady } from "@/lib/env";
import { SessionProvider, useSession } from "@/lib/session";
import { SyncProvider } from "@/lib/sync-provider";
import { withBackdrop } from "@/components/glass";
import { colors } from "@/theme";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  if (!fontsLoaded) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <I18nProvider>
        {envReady ? (
          <SessionProvider>
            <SyncProvider>
              <Navigator />
            </SyncProvider>
          </SessionProvider>
        ) : (
          <NotConfigured />
        )}
      </I18nProvider>
    </SafeAreaProvider>
  );
}

function NotConfigured() {
  const { t } = useI18n();
  useEffect(() => void SplashScreen.hideAsync(), []);
  return (
    <View style={{ flex: 1, justifyContent: "center", backgroundColor: colors.background }}>
      <EmptyState icon="alert" title={t("config.title")} text={t("config.text")} />
    </View>
  );
}

function Navigator() {
  const { ready, session } = useSession();
  const { t } = useI18n();
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;
  const signedIn = Boolean(session);

  return (
    <Stack
      screenLayout={withBackdrop}
      screenOptions={{
        headerStyle: { backgroundColor: colors.header },
        headerTintColor: colors.primaryForeground,
        headerTitleStyle: { fontFamily: font.semibold },
        contentStyle: { backgroundColor: colors.background },
        headerBackButtonDisplayMode: "minimal",
      }}
    >
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="assignment/[id]" options={{ title: t("assignments.detailTitle") }} />
        <Stack.Screen name="farmer/[key]" options={{ title: t("farmers.detailTitle") }} />
        <Stack.Screen name="farmer/form" options={{ title: t("farmers.formTitle") }} />
        <Stack.Screen name="farm/form" options={{ title: t("farms.formTitle") }} />
        <Stack.Screen name="record/form" options={{ title: t("records.title") }} />
        <Stack.Screen name="news" options={{ title: t("news.title") }} />
        <Stack.Screen name="learning/index" options={{ title: t("learning.title") }} />
        <Stack.Screen name="learning/[id]" options={{ title: t("learning.title") }} />
        <Stack.Screen name="support/index" options={{ title: t("support.title") }} />
        <Stack.Screen name="support/new" options={{ title: t("support.new") }} />
        <Stack.Screen name="support/[id]" options={{ title: t("support.title") }} />
        <Stack.Screen name="market/index" options={{ title: t("market.title") }} />
        <Stack.Screen name="market/[dealer]" options={{ title: t("market.dealer") }} />
        <Stack.Screen name="business" options={{ title: t("business.title") }} />
        <Stack.Screen name="budget" options={{ title: t("budget.title") }} />
        <Stack.Screen name="survey/fill" options={{ title: t("fill.title") }} />
        <Stack.Screen name="sample/form" options={{ title: t("samples.formTitle") }} />
        <Stack.Screen name="sample/[key]" options={{ title: t("samples.detailTitle") }} />
        <Stack.Screen name="scan/form" options={{ title: t("scans.formTitle") }} />
        <Stack.Screen name="scan/[key]" options={{ title: t("scans.detailTitle") }} />
        <Stack.Screen name="plan/[id]" options={{ title: t("plans.detailTitle") }} />
      </Stack.Protected>
    </Stack>
  );
}
