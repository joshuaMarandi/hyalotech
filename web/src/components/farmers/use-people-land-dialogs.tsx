"use client";

import { useState } from "react";
import type { FarmerOption } from "@/components/forms/farmer-picker";
import { FarmDetailSheet } from "@/components/farms/farm-detail-sheet";
import { FarmFormSheet } from "@/components/farms/farm-form-sheet";
import type { FarmerListRow, FarmListRow } from "@/lib/datasets";
import { FarmerDetailSheet } from "./farmer-detail-sheet";
import { FarmerFormDialog } from "./farmer-form-dialog";

/**
 * Shared dialog and sheet state for farmers and farms, so a farmer's sheet can
 * open a farm and a farm can open its farmer from any page.
 */
export function usePeopleLandDialogs({ creating, onCreateClosed }: { creating?: "farmer" | "farm"; onCreateClosed?: () => void } = {}) {
  const [farmerForm, setFarmerForm] = useState<{ open: boolean; farmer: FarmerListRow | null }>({ open: creating === "farmer", farmer: null });
  const [farmForm, setFarmForm] = useState<{ open: boolean; farm: FarmListRow | null; farmer: FarmerOption | null }>({
    open: creating === "farm",
    farm: null,
    farmer: null,
  });
  const [farmerId, setFarmerId] = useState<string | null>(null);
  const [farmId, setFarmId] = useState<string | null>(null);

  const actions = {
    addFarmer: () => setFarmerForm({ open: true, farmer: null }),
    editFarmer: (farmer: FarmerListRow) => setFarmerForm({ open: true, farmer }),
    viewFarmer: (id: string) => {
      setFarmId(null);
      setFarmerId(id);
    },
    addFarm: (farmer?: FarmerOption | null) => setFarmForm({ open: true, farm: null, farmer: farmer ?? null }),
    editFarm: (farm: FarmListRow) => setFarmForm({ open: true, farm, farmer: null }),
    viewFarm: (id: string) => setFarmId(id),
  };

  const dialogs = (
    <>
      <FarmerDetailSheet
        farmerId={farmerId}
        onOpenChange={(o) => !o && setFarmerId(null)}
        onEdit={actions.editFarmer}
        onAddFarm={(f) =>
          actions.addFarm({ id: f.id ?? "", farmer_code: f.farmer_code ?? "", full_name: f.full_name ?? "", village_name: f.village_name })
        }
        onOpenFarm={actions.viewFarm}
      />
      <FarmDetailSheet farmId={farmId} onOpenChange={(o) => !o && setFarmId(null)} onEdit={actions.editFarm} onOpenFarmer={actions.viewFarmer} />
      <FarmerFormDialog
        open={farmerForm.open}
        farmer={farmerForm.farmer}
        onOpenChange={(open) => {
          setFarmerForm((s) => ({ ...s, open }));
          if (!open && creating === "farmer") onCreateClosed?.();
        }}
        onSaved={(id) => !farmerForm.farmer && setFarmerId(id)}
      />
      <FarmFormSheet
        open={farmForm.open}
        farm={farmForm.farm}
        farmer={farmForm.farmer}
        onOpenChange={(open) => {
          setFarmForm((s) => ({ ...s, open }));
          if (!open && creating === "farm") onCreateClosed?.();
        }}
        onSaved={(id) => !farmForm.farm && setFarmId(id)}
      />
    </>
  );

  return { actions, dialogs };
}
