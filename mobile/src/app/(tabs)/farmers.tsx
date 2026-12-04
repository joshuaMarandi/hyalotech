import { useState } from "react";
import { FlatList, View } from "react-native";
import { router } from "expo-router";
import { Icon } from "@/components/icon";
import { Button, Card, EmptyState, Row, SearchInput, T } from "@/components/ui";
import { useI18n } from "@/i18n";
import { listFarmers, useLocal } from "@/lib/repo";
import { useSession } from "@/lib/session";
import { colors } from "@/theme";

export default function Farmers() {
  const { t, tp } = useI18n();
  const { can } = useSession();
  const [q, setQ] = useState("");
  const farmers = useLocal(() => listFarmers(q), [q]);
  const canCreate = can("farmers", "create");

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 16, paddingBottom: 8, gap: 8 }}>
        <SearchInput value={q} onChangeText={setQ} placeholder={t("farmers.search")} />
        <T variant="caption" color={colors.mutedForeground}>
          {tp("farmers.count", farmers.length)}
        </T>
      </View>
      <FlatList
        data={farmers}
        keyExtractor={(f) => f.key}
        contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 8, paddingBottom: 96 }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <EmptyState
            icon="users"
            title={q ? t("common.noResults") : t("farmers.emptyTitle")}
            text={q ? undefined : t("farmers.emptyText")}
          />
        }
        renderItem={({ item: f }) => (
          <Card onPress={() => router.push({ pathname: "/farmer/[key]", params: { key: f.key } })}>
            <Row>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="label" weight="semibold">
                  {f.full_name}
                </T>
                <T variant="caption" color={colors.mutedForeground}>
                  {[f.farmer_code || t("farmers.notSynced"), f.village_name].filter(Boolean).join("  |  ")}
                </T>
              </View>
              {f.pending ? <Icon name="clock" size={18} color={colors.warning} /> : null}
              <Icon name="chevronRight" color={colors.mutedForeground} />
            </Row>
          </Card>
        )}
      />
      {canCreate ? (
        <View style={{ position: "absolute", left: 16, right: 16, bottom: 16 }}>
          <Button icon="plus" label={t("farmers.register")} onPress={() => router.push("/farmer/form")} />
        </View>
      ) : null}
    </View>
  );
}
