import { useMemo, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, minTouchTarget, radius, typography } from "@/theme";
import { useI18n } from "@/i18n";
import { Icon, type IconName } from "./icon";
import { glassSurface } from "./glass";

// Typography -----------------------------------------------------------------
export const font = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
} as const;

type Variant = "body" | "caption" | "label" | "title" | "heading";
const variantStyle: Record<Variant, TextStyle> = {
  body: { fontSize: typography.sizes.body, lineHeight: 24, fontFamily: font.regular },
  caption: { fontSize: typography.sizes.caption, lineHeight: 18, fontFamily: font.regular },
  label: { fontSize: 15, lineHeight: 20, fontFamily: font.medium },
  title: { fontSize: typography.sizes.title, lineHeight: 28, fontFamily: font.semibold },
  heading: { fontSize: typography.sizes.heading, lineHeight: 32, fontFamily: font.bold },
};

export function T({
  children,
  variant = "body",
  color = colors.foreground,
  weight,
  style,
  numberOfLines,
}: {
  children: ReactNode;
  variant?: Variant;
  color?: string;
  weight?: keyof typeof font;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  return (
    <Text numberOfLines={numberOfLines} style={[variantStyle[variant], { color }, weight && { fontFamily: font[weight] }, style]}>
      {children}
    </Text>
  );
}

// Layout ---------------------------------------------------------------------
export function Screen({ children, scroll = true, footer }: { children: ReactNode; scroll?: boolean; footer?: ReactNode }) {
  return (
    <SafeAreaView edges={["bottom"]} style={s.screen}>
      {scroll ? (
        <ScrollView contentContainerStyle={s.screenContent} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[s.screenContent, { flex: 1 }]}>{children}</View>
      )}
      {footer ? <View style={s.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function Card({ children, onPress, style }: { children: ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle> }) {
  if (!onPress) return <View style={[s.card, style]}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.card, pressed && s.pressed, style]} accessibilityRole="button">
      {children}
    </Pressable>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <View style={s.sectionTitle}>
      <T variant="label" color={colors.mutedForeground} style={{ flex: 1 }}>
        {children}
      </T>
      {action}
    </View>
  );
}

/** Label and value pair for detail screens. */
export function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <View style={s.infoRow}>
      <T variant="caption" color={colors.mutedForeground}>
        {label}
      </T>
      {typeof value === "string" || typeof value === "number" ? <T>{value === "" ? "-" : value}</T> : value}
    </View>
  );
}

export function Row({ children, gap = 8, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", gap }, style]}>{children}</View>;
}

// Buttons --------------------------------------------------------------------
type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "destructive";
const buttonColors: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.primary, fg: colors.primaryForeground, border: colors.primary },
  secondary: { bg: colors.accent, fg: colors.accentForeground, border: colors.accent },
  outline: { bg: colors.card, fg: colors.foreground, border: colors.border },
  ghost: { bg: "transparent", fg: colors.foreground, border: "transparent" },
  destructive: { bg: colors.destructive, fg: "#FFFFFF", border: colors.destructive },
};

export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  loading = false,
  disabled = false,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = buttonColors[variant];
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy: loading }}
      style={({ pressed }) => [s.button, { backgroundColor: c.bg, borderColor: c.border }, pressed && s.pressed, off && s.disabled, style]}
    >
      {loading ? <ActivityIndicator color={c.fg} /> : icon ? <Icon name={icon} size={20} color={c.fg} /> : null}
      <T variant="label" color={c.fg} weight="semibold">
        {label}
      </T>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, color = colors.foreground }: { icon: IconName; onPress: () => void; label: string; color?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} accessibilityRole="button" hitSlop={4} style={({ pressed }) => [s.iconButton, pressed && s.pressed]}>
      <Icon name={icon} color={color} />
    </Pressable>
  );
}

// Badges and chips -----------------------------------------------------------
export type Tone = "neutral" | "info" | "success" | "warning" | "destructive" | "accent";
const toneColor: Record<Tone, string> = {
  neutral: colors.mutedForeground,
  info: colors.info,
  success: colors.success,
  warning: colors.warning,
  destructive: colors.destructive,
  accent: colors.accent,
};

/** Status label: outlined, coloured text and dot, never colour alone. */
export function Badge({ label, tone = "neutral" }: { label: string; tone?: Tone }) {
  const c = toneColor[tone];
  return (
    <View style={[s.badge, { borderColor: c }]}>
      <View style={[s.badgeDot, { backgroundColor: c }]} />
      <T variant="caption" color={tone === "neutral" ? colors.foreground : c} weight="medium">
        {label}
      </T>
    </View>
  );
}

export function Chip({ label, selected, onPress, icon }: { label: string; selected: boolean; onPress: () => void; icon?: IconName }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      style={({ pressed }) => [s.chip, selected && s.chipSelected, pressed && s.pressed]}
    >
      {selected ? <Icon name="check" size={16} color={colors.primaryForeground} /> : icon ? <Icon name={icon} size={16} /> : null}
      <T variant="label" color={selected ? colors.primaryForeground : colors.foreground}>
        {label}
      </T>
    </Pressable>
  );
}

export function Banner({ tone, title, text, icon = "alert", action }: { tone: Tone; title: string; text?: string; icon?: IconName; action?: ReactNode }) {
  const c = toneColor[tone];
  return (
    <View style={[s.banner, { borderColor: c }]}>
      <Icon name={icon} color={c} />
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="label" weight="semibold">
          {title}
        </T>
        {text ? (
          <T variant="caption" color={colors.mutedForeground}>
            {text}
          </T>
        ) : null}
        {action}
      </View>
    </View>
  );
}

export function EmptyState({ icon, title, text, action }: { icon: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={s.empty}>
      <View style={s.emptyIcon}>
        <Icon name={icon} size={28} color={colors.mutedForeground} />
      </View>
      <T variant="title" style={{ textAlign: "center" }}>
        {title}
      </T>
      {text ? (
        <T color={colors.mutedForeground} style={{ textAlign: "center" }}>
          {text}
        </T>
      ) : null}
      {action}
    </View>
  );
}

// Form fields ----------------------------------------------------------------
export function FieldShell({ label, required, error, hint, children }: { label: string; required?: boolean; error?: string; hint?: string; children: ReactNode }) {
  return (
    <View style={s.field}>
      <T variant="label">
        {label}
        {required ? <T color={colors.destructive}> *</T> : null}
      </T>
      {children}
      {error ? (
        <T variant="caption" color={colors.destructive} weight="medium">
          {error}
        </T>
      ) : hint ? (
        <T variant="caption" color={colors.mutedForeground}>
          {hint}
        </T>
      ) : null}
    </View>
  );
}

export function TextField({
  label,
  value,
  onChangeText,
  onBlur,
  error,
  hint,
  required,
  placeholder,
  keyboardType,
  multiline,
  secureTextEntry,
  autoCapitalize,
  autoComplete,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  onBlur?: () => void;
  error?: string;
  hint?: string;
  required?: boolean;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
  secureTextEntry?: boolean;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  autoComplete?: "email" | "password" | "tel" | "name" | "off";
}) {
  return (
    <FieldShell label={label} required={required} error={error} hint={hint}>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onBlur={onBlur}
        placeholder={placeholder}
        placeholderTextColor={colors.mutedForeground}
        keyboardType={keyboardType}
        multiline={multiline}
        secureTextEntry={secureTextEntry}
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        accessibilityLabel={label}
        style={[s.input, multiline && s.inputMultiline, error ? s.inputError : null]}
      />
    </FieldShell>
  );
}

export type Option = { value: string; label: string; hint?: string };

/** Select field that opens a full-screen list with search (works with long village lists). */
export function SelectField({
  label,
  value,
  options,
  onChange,
  error,
  hint,
  required,
  placeholder,
  disabled,
  clearable = true,
}: {
  label: string;
  value: string | null;
  options: Option[];
  onChange: (v: string | null) => void;
  error?: string;
  hint?: string;
  required?: boolean;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const selected = options.find((o) => o.value === value);
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return term ? options.filter((o) => o.label.toLowerCase().includes(term)) : options;
  }, [options, q]);

  return (
    <FieldShell label={label} required={required} error={error} hint={hint}>
      <Pressable
        onPress={() => setOpen(true)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[s.input, s.select, error ? s.inputError : null, disabled && s.disabled]}
      >
        <T color={selected ? colors.foreground : colors.mutedForeground} style={{ flex: 1 }} numberOfLines={1}>
          {selected?.label ?? placeholder ?? t("common.select")}
        </T>
        <Icon name="chevronDown" size={20} color={colors.mutedForeground} />
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={s.modalScreen}>
          <View style={s.modalHeader}>
            <IconButton icon="x" label={t("common.close")} onPress={() => setOpen(false)} />
            <T variant="title" style={{ flex: 1 }} numberOfLines={1}>
              {label}
            </T>
            {clearable && value ? (
              <Button
                variant="ghost"
                label={t("common.clear")}
                onPress={() => {
                  onChange(null);
                  setOpen(false);
                }}
              />
            ) : null}
          </View>
          {options.length > 8 ? (
            <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
              <SearchInput value={q} onChangeText={setQ} />
            </View>
          ) : null}
          <FlatList
            data={filtered}
            keyExtractor={(o) => o.value}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<T color={colors.mutedForeground} style={{ padding: 16 }}>{t("common.noResults")}</T>}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  onChange(item.value);
                  setOpen(false);
                  setQ("");
                }}
                style={({ pressed }) => [s.option, pressed && s.pressed]}
                accessibilityRole="radio"
                accessibilityState={{ selected: item.value === value }}
              >
                <View style={{ flex: 1 }}>
                  <T weight={item.value === value ? "semibold" : "regular"}>{item.label}</T>
                  {item.hint ? (
                    <T variant="caption" color={colors.mutedForeground}>
                      {item.hint}
                    </T>
                  ) : null}
                </View>
                {item.value === value ? <Icon name="check" color={colors.accent} /> : null}
              </Pressable>
            )}
          />
        </SafeAreaView>
      </Modal>
    </FieldShell>
  );
}

export function SearchInput({ value, onChangeText, placeholder }: { value: string; onChangeText: (v: string) => void; placeholder?: string }) {
  const { t } = useI18n();
  return (
    <View style={[s.input, s.search]}>
      <Icon name="search" size={20} color={colors.mutedForeground} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder ?? t("common.search")}
        placeholderTextColor={colors.mutedForeground}
        style={s.searchText}
        accessibilityLabel={placeholder ?? t("common.search")}
        returnKeyType="search"
      />
      {value ? <IconButton icon="x" label={t("common.clear")} onPress={() => onChangeText("")} color={colors.mutedForeground} /> : null}
    </View>
  );
}

// Confirm modal (replaces native alerts) ---------------------------------------
export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel,
  destructive,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={s.backdrop}>
        <View style={s.dialog} accessibilityRole="alert">
          <T variant="title">{title}</T>
          {message ? <T color={colors.mutedForeground}>{message}</T> : null}
          {children}
          <View style={s.dialogActions}>
            <Button variant="outline" label={t("common.cancel")} onPress={onCancel} style={{ flex: 1 }} />
            <Button variant={destructive ? "destructive" : "primary"} label={confirmLabel} onPress={onConfirm} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export const s = StyleSheet.create({
  // Transparent so the glass backdrop drawn by the navigator shows through.
  screen: { flex: 1, backgroundColor: "transparent" },
  screenContent: { padding: 16, gap: 16 },
  footer: { padding: 16, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.card, gap: 8 },
  card: { ...glassSurface, borderRadius: radius, padding: 16, gap: 8 },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.5 },
  sectionTitle: { flexDirection: "row", alignItems: "center", marginTop: 4 },
  infoRow: { gap: 2, paddingVertical: 4 },
  button: {
    minHeight: minTouchTarget,
    paddingHorizontal: 16,
    borderRadius: radius,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  iconButton: { width: minTouchTarget, height: minTouchTarget, alignItems: "center", justifyContent: "center", borderRadius: radius },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: "flex-start" },
  badgeDot: { width: 8, height: 8, borderRadius: 4 },
  chip: {
    minHeight: minTouchTarget - 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  banner: { flexDirection: "row", gap: 12, padding: 12, borderWidth: 1, borderLeftWidth: 4, borderRadius: radius, backgroundColor: colors.glass },
  empty: { alignItems: "center", gap: 8, paddingVertical: 48, paddingHorizontal: 24 },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.muted, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  field: { gap: 6 },
  input: {
    minHeight: minTouchTarget,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    fontSize: typography.sizes.body,
    fontFamily: font.regular,
    color: colors.foreground,
  },
  inputMultiline: { minHeight: 96, paddingTop: 12, textAlignVertical: "top" },
  inputError: { borderColor: colors.destructive, borderWidth: 2 },
  select: { flexDirection: "row", alignItems: "center", gap: 8 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, paddingRight: 0 },
  searchText: { flex: 1, fontSize: typography.sizes.body, fontFamily: font.regular, color: colors.foreground, minHeight: minTouchTarget },
  modalScreen: { flex: 1, backgroundColor: colors.background },
  modalHeader: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 8 },
  option: {
    minHeight: minTouchTarget + 8,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.card,
  },
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", padding: 24 },
  dialog: { backgroundColor: colors.card, borderRadius: radius + 4, borderWidth: 1, borderColor: colors.glassBorder, padding: 20, gap: 12 },
  dialogActions: { flexDirection: "row", gap: 8, marginTop: 8 },
});
