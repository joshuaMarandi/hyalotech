import { useState } from "react";
import { Image, KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Banner, Button, Chip, Row, T, TextField } from "@/components/ui";
import { useI18n } from "@/i18n";
import { useSession } from "@/lib/session";
import { errorText, signInSchema, type SignInForm } from "@/lib/validation";
import { colors } from "@/theme";

export default function SignIn() {
  const { t, tx, locale, setLocale } = useI18n();
  const { signIn } = useSession();
  const [failure, setFailure] = useState<"invalid" | "offline" | "inactive" | null>(null);
  const { control, handleSubmit, formState } = useForm<SignInForm>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  const submit = handleSubmit(async (v) => {
    setFailure(null);
    const r = await signIn(v.email, v.password);
    if (r.error) setFailure(r.error);
  });

  return (
    <SafeAreaView style={st.screen}>
      <KeyboardAvoidingView behavior="height" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
          <View style={st.brand}>
            <View style={st.logoTile}>
              <Image source={require("../../assets/splash-icon.png")} style={st.logo} accessibilityIgnoresInvertColors />
            </View>
            <T variant="heading" color={colors.primaryForeground}>
              Hyalotech
            </T>
            <T color={colors.primaryForeground}>{t("signIn.tagline")}</T>
          </View>
          <View style={st.card}>
            <T variant="title">{t("signIn.title")}</T>
            {failure ? <Banner tone="destructive" title={t(`signIn.errors.${failure}`)} /> : null}
            <Controller
              control={control}
              name="email"
              render={({ field, fieldState }) => (
                <TextField
                  label={t("signIn.email")}
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  error={errorText(fieldState.error, tx)}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  required
                />
              )}
            />
            <Controller
              control={control}
              name="password"
              render={({ field, fieldState }) => (
                <TextField
                  label={t("signIn.password")}
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  error={errorText(fieldState.error, tx)}
                  secureTextEntry
                  autoCapitalize="none"
                  autoComplete="password"
                  required
                />
              )}
            />
            <Button label={t("signIn.submit")} onPress={() => void submit()} loading={formState.isSubmitting} />
            <T variant="caption" color={colors.mutedForeground}>
              {t("signIn.help")}
            </T>
          </View>
          <Row style={{ justifyContent: "center" }}>
            <Chip label="Kiswahili" selected={locale === "sw"} onPress={() => setLocale("sw")} />
            <Chip label="English" selected={locale === "en"} onPress={() => setLocale("en")} />
          </Row>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "transparent" },
  content: { flexGrow: 1, justifyContent: "center", padding: 16, gap: 16 },
  logoTile: { width: 52, height: 52, borderRadius: 12, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", marginBottom: 8 },
  logo: { width: 44, height: 44 },
  brand: { backgroundColor: colors.header, borderRadius: 16, borderWidth: 1, borderColor: colors.glassBorder, padding: 20, gap: 4 },
  card: { backgroundColor: colors.card, borderRadius: 8, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 16 },
});
