"use client";

import { useEffect, useState, useTransition } from "react";
import { MapPin, Pencil, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/shared/empty-state";
import { FormFieldError } from "@/components/shared/form-field-error";
import { useCan } from "@/components/providers/session-provider";
import { useDistricts, useRegions, useVillages, useWards } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { placeNameSchema, type PlaceNameInput } from "@/lib/validation";

type Place = { id: number; name: string };
type Target = { kind: "ward" | "village"; place: Place | null };

/**
 * Wards and villages under the seeded regions and districts. Places are
 * renamed, not deleted, because farmers and farms refer to them.
 */
export function GeographySettings() {
  const t = useTranslations();
  const canEdit = useCan("settings", "edit");
  const [regionId, setRegionId] = useState<number | null>(null);
  const [districtId, setDistrictId] = useState<number | null>(null);
  const [ward, setWard] = useState<Place | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const regions = useRegions();
  const districts = useDistricts(regionId);
  const wards = useWards(districtId);
  const villages = useVillages(ward?.id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Field className="w-56">
          <FieldLabel htmlFor="g_region">{t("geo.region")}</FieldLabel>
          <Select
            value={regionId ? String(regionId) : ""}
            onValueChange={(v) => {
              setRegionId(Number(v));
              setDistrictId(null);
              setWard(null);
            }}
          >
            <SelectTrigger id="g_region" className="w-full">
              <SelectValue placeholder={t("common.select")} />
            </SelectTrigger>
            <SelectContent>
              {(regions.data ?? []).map((r) => (
                <SelectItem key={r.id} value={String(r.id)}>
                  {r.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field className="w-56">
          <FieldLabel htmlFor="g_district">{t("geo.district")}</FieldLabel>
          <Select
            value={districtId ? String(districtId) : ""}
            disabled={!regionId}
            onValueChange={(v) => {
              setDistrictId(Number(v));
              setWard(null);
            }}
          >
            <SelectTrigger id="g_district" className="w-full">
              <SelectValue placeholder={t("common.select")} />
            </SelectTrigger>
            <SelectContent>
              {(districts.data ?? []).map((d) => (
                <SelectItem key={d.id} value={String(d.id)}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      {!districtId ? (
        <EmptyState icon={MapPin} title={t("settings.pickDistrict")} description={t("settings.pickDistrictHint")} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <PlaceList
            title={t("geo.wards")}
            description={t("settings.wardsDescription")}
            loading={wards.isPending}
            places={wards.data ?? []}
            selectedId={ward?.id}
            onSelect={setWard}
            canEdit={canEdit}
            onAdd={() => setTarget({ kind: "ward", place: null })}
            onRename={(p) => setTarget({ kind: "ward", place: p })}
            emptyLabel={t("settings.noWards")}
          />
          <PlaceList
            title={ward ? t("settings.villagesIn", { ward: ward.name }) : t("geo.villages")}
            description={ward ? t("settings.villagesDescription") : t("settings.pickWard")}
            loading={Boolean(ward) && villages.isPending}
            places={ward ? (villages.data ?? []) : []}
            canEdit={canEdit && Boolean(ward)}
            onAdd={() => setTarget({ kind: "village", place: null })}
            onRename={(p) => setTarget({ kind: "village", place: p })}
            emptyLabel={ward ? t("settings.noVillages") : t("settings.pickWard")}
          />
        </div>
      )}

      <PlaceDialog target={target} parentId={target?.kind === "ward" ? districtId : (ward?.id ?? null)} onDone={() => setTarget(null)} />
    </div>
  );
}

function PlaceList({
  title,
  description,
  loading,
  places,
  selectedId,
  onSelect,
  canEdit,
  onAdd,
  onRename,
  emptyLabel,
}: {
  title: string;
  description: string;
  loading: boolean;
  places: Place[];
  selectedId?: number;
  onSelect?: (p: Place) => void;
  canEdit: boolean;
  onAdd: () => void;
  onRename: (p: Place) => void;
  emptyLabel: string;
}) {
  const t = useTranslations();
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
        {canEdit ? (
          <CardAction>
            <Button size="sm" variant="outline" onClick={onAdd}>
              <Plus aria-hidden />
              {t("common.add")}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : places.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{emptyLabel}</p>
        ) : (
          <ScrollArea className="h-80 rounded-lg border">
            <ul className="divide-y">
              {places.map((p) => (
                <li key={p.id} className={cn("flex items-center gap-2 px-3 py-1.5 text-sm", selectedId === p.id && "bg-accent")}>
                  {onSelect ? (
                    <button type="button" className="flex-1 py-1 text-left hover:underline" aria-pressed={selectedId === p.id} onClick={() => onSelect(p)}>
                      {p.name}
                    </button>
                  ) : (
                    <span className="flex-1 py-1">{p.name}</span>
                  )}
                  {canEdit ? (
                    <Button variant="ghost" size="icon-sm" aria-label={t("settings.renamePlace", { name: p.name })} onClick={() => onRename(p)}>
                      <Pencil aria-hidden />
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  );
}

function PlaceDialog({ target, parentId, onDone }: { target: Target | null; parentId: number | null; onDone: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const form = useForm<PlaceNameInput>({ resolver: zodResolver(placeNameSchema), defaultValues: { name: "" } });
  const { errors } = form.formState;

  useEffect(() => {
    if (target) form.reset({ name: target.place?.name ?? "" });
  }, [target, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      if (!target || !parentId) return;
      const supabase = createClient();
      const name = v.name.replace(/\s+/g, " ");
      const { error } =
        target.kind === "ward"
          ? target.place
            ? await supabase.from("wards").update({ name }).eq("id", target.place.id)
            : await supabase.from("wards").insert({ name, district_id: parentId })
          : target.place
            ? await supabase.from("villages").update({ name }).eq("id", target.place.id)
            : await supabase.from("villages").insert({ name, ward_id: parentId });
      if (error) {
        if (error.code === "23505") form.setError("name", { message: t("settings.placeTaken") });
        else toast.error(error.message);
        return;
      }
      toast.success(t("settings.placeSaved"));
      await queryClient.invalidateQueries({ queryKey: ["ref", target.kind === "ward" ? "wards" : "villages"] });
      onDone();
    }),
  );

  const kind = target?.kind ?? "ward";
  return (
    <Dialog open={Boolean(target)} onOpenChange={(o) => !o && !pending && onDone()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{target?.place ? t(`settings.rename.${kind}`) : t(`settings.add.${kind}`)}</DialogTitle>
          <DialogDescription>{t("common.requiredHint")}</DialogDescription>
        </DialogHeader>
        <form id="place-form" onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <Field data-invalid={Boolean(errors.name)}>
              <FieldLabel htmlFor="place_name">{t("settings.placeName")} *</FieldLabel>
              <Input id="place_name" autoComplete="off" aria-invalid={Boolean(errors.name)} {...form.register("name")} />
              <FormFieldError error={errors.name} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onDone}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="place-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
