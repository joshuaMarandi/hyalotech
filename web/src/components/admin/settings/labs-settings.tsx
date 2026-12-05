"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { FlaskConical, Plus, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shared/empty-state";
import { FormFieldError } from "@/components/shared/form-field-error";
import { StatusBadge } from "@/components/shared/status-badge";
import { RowActions } from "@/components/shared/data-table/row-actions";
import { useCan } from "@/components/providers/session-provider";
import { useRegions } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import type { Tables } from "@/lib/database.types";
import { labSchema, type LabInput } from "@/lib/validation";

type LabRow = Tables<"labs"> & { lab_members: { profile_id: string }[] };

const empty: LabInput = { name: "", region_id: "", phone: "", email: "", address: "", is_active: true };

/** Soil laboratories and the lab technicians who work in each. Labs are deactivated, never deleted. */
export function LabsSettings() {
  const t = useTranslations();
  const canEdit = useCan("settings", "edit");
  const regions = useRegions();
  const [q, setQ] = useState("");
  const [dialog, setDialog] = useState<{ open: boolean; lab: LabRow | null }>({ open: false, lab: null });
  const labs = useQuery({
    queryKey: ["settings-labs"],
    queryFn: async () => {
      const { data, error } = await createClient().from("labs").select("*, lab_members(profile_id)").order("name");
      if (error) throw error;
      return data as LabRow[];
    },
  });
  const regionName = (id: number | null) => regions.data?.find((r) => r.id === id)?.name ?? "";
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (labs.data ?? []).filter((l) => !needle || [l.name, l.address ?? "", l.email ?? ""].some((v) => v.toLowerCase().includes(needle)));
  }, [labs.data, q]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <InputGroup className="w-full max-w-xs">
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput placeholder={t("labs.search")} aria-label={t("labs.search")} value={q} onChange={(e) => setQ(e.target.value)} />
        </InputGroup>
        {canEdit ? (
          <Button onClick={() => setDialog({ open: true, lab: null })}>
            <Plus aria-hidden />
            {t("labs.add")}
          </Button>
        ) : null}
      </div>
      <div className="rounded-lg border bg-card">
        {labs.isPending ? (
          <Skeleton className="m-4 h-40" />
        ) : rows.length === 0 ? (
          <EmptyState icon={FlaskConical} title={q ? t("table.noMatches") : t("labs.empty")} className="border-0" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-primary">{t("labs.fields.name")}</TableHead>
                <TableHead className="text-primary">{t("geo.region")}</TableHead>
                <TableHead className="text-primary">{t("labs.fields.phone")}</TableHead>
                <TableHead className="text-primary">{t("labs.fields.members")}</TableHead>
                <TableHead className="text-primary">{t("users.fields.status")}</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">{t("common.actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="font-medium">{l.name}</TableCell>
                  <TableCell>{regionName(l.region_id)}</TableCell>
                  <TableCell>{l.phone}</TableCell>
                  <TableCell className="tabular-nums">{l.lab_members.length}</TableCell>
                  <TableCell>
                    <StatusBadge tone={l.is_active ? "success" : "neutral"}>{l.is_active ? t("users.status.active") : t("users.status.inactive")}</StatusBadge>
                  </TableCell>
                  <TableCell>{canEdit ? <RowActions onEdit={() => setDialog({ open: true, lab: l })} /> : null}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      <LabDialog open={dialog.open} lab={dialog.lab} onOpenChange={(open) => setDialog((s) => ({ ...s, open }))} />
    </div>
  );
}

function useLabTechnicians(enabled: boolean) {
  return useQuery({
    queryKey: ["ref", "lab-technicians"],
    enabled,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("users_list")
        .select("id, full_name, email")
        .eq("role_key", "lab_technician")
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("full_name");
      if (error) throw error;
      return data.map((u) => ({ id: u.id ?? "", name: u.full_name || u.email || "" }));
    },
  });
}

function LabDialog({ open, lab, onOpenChange }: { open: boolean; lab: LabRow | null; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const regions = useRegions();
  const technicians = useLabTechnicians(open);
  const [members, setMembers] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const form = useForm<LabInput>({ resolver: zodResolver(labSchema), defaultValues: empty });
  const { errors } = form.formState;

  useEffect(() => {
    if (!open) return;
    form.reset(
      lab
        ? {
            name: lab.name,
            region_id: lab.region_id ? String(lab.region_id) : "",
            phone: lab.phone ?? "",
            email: lab.email ?? "",
            address: lab.address ?? "",
            is_active: lab.is_active,
          }
        : empty,
    );
  }, [open, lab, form]);

  const openKey = open ? String(lab?.id ?? "new") : null;
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (openKey !== openedFor) {
    setOpenedFor(openKey);
    if (openKey) setMembers(lab?.lab_members.map((m) => m.profile_id) ?? []);
  }

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const row = {
        name: v.name,
        region_id: v.region_id ? Number(v.region_id) : null,
        phone: v.phone || null,
        email: v.email || null,
        address: v.address || null,
        is_active: v.is_active,
      };
      const db = createClient();
      const saved = lab ? await db.from("labs").update(row).eq("id", lab.id).select("id").single() : await db.from("labs").insert(row).select("id").single();
      if (saved.error) {
        if (saved.error.code === "23505") form.setError("name", { message: t("labs.nameTaken") });
        else toast.error(saved.error.message);
        return;
      }
      const before = lab?.lab_members.map((m) => m.profile_id) ?? [];
      const removed = before.filter((x) => !members.includes(x));
      const added = members.filter((x) => !before.includes(x));
      if (removed.length) {
        const { error } = await db.from("lab_members").delete().eq("lab_id", saved.data.id).in("profile_id", removed);
        if (error) return void toast.error(error.message);
      }
      if (added.length) {
        const { error } = await db.from("lab_members").insert(added.map((profile_id) => ({ lab_id: saved.data.id, profile_id })));
        if (error) return void toast.error(error.message);
      }
      toast.success(t("common.saved"));
      await queryClient.invalidateQueries({ queryKey: ["settings-labs"] });
      await queryClient.invalidateQueries({ queryKey: ["ref", "labs"] });
      onOpenChange(false);
    }),
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{lab ? t("labs.edit") : t("labs.add")}</DialogTitle>
          <DialogDescription>{t("common.requiredHint")}</DialogDescription>
        </DialogHeader>
        <form id="lab-form" onSubmit={onSubmit} noValidate className="max-h-[65vh] overflow-y-auto pr-1">
          <FieldGroup className="gap-4">
            <Field data-invalid={Boolean(errors.name)}>
              <FieldLabel htmlFor="lab_name">{t("labs.fields.name")} *</FieldLabel>
              <Input id="lab_name" aria-invalid={Boolean(errors.name)} {...form.register("name")} />
              <FormFieldError error={errors.name} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="lab_region">{t("geo.region")}</FieldLabel>
                <Controller
                  control={form.control}
                  name="region_id"
                  render={({ field }) => (
                    <Select value={field.value || "none"} onValueChange={(v) => field.onChange(v === "none" ? "" : v)}>
                      <SelectTrigger id="lab_region" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">{t("labs.noRegion")}</SelectItem>
                        {(regions.data ?? []).map((r) => (
                          <SelectItem key={r.id} value={String(r.id)}>
                            {r.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </Field>
              <Field data-invalid={Boolean(errors.phone)}>
                <FieldLabel htmlFor="lab_phone">{t("labs.fields.phone")}</FieldLabel>
                <Input id="lab_phone" inputMode="tel" aria-invalid={Boolean(errors.phone)} {...form.register("phone")} />
                <FormFieldError error={errors.phone} />
              </Field>
            </div>
            <Field data-invalid={Boolean(errors.email)}>
              <FieldLabel htmlFor="lab_email">{t("labs.fields.email")}</FieldLabel>
              <Input id="lab_email" type="email" aria-invalid={Boolean(errors.email)} {...form.register("email")} />
              <FormFieldError error={errors.email} />
            </Field>
            <Field data-invalid={Boolean(errors.address)}>
              <FieldLabel htmlFor="lab_address">{t("labs.fields.address")}</FieldLabel>
              <Textarea id="lab_address" rows={2} aria-invalid={Boolean(errors.address)} {...form.register("address")} />
              <FormFieldError error={errors.address} />
            </Field>
            <FieldSet>
              <FieldLegend variant="label">{t("labs.fields.members")}</FieldLegend>
              <FieldDescription>{t("labs.membersHint")}</FieldDescription>
              {technicians.isPending ? (
                <Skeleton className="h-16" />
              ) : technicians.data?.length ? (
                <div className="space-y-2">
                  {technicians.data.map((u) => (
                    <div key={u.id} className="flex items-center gap-3">
                      <Checkbox
                        id={`lab_m_${u.id}`}
                        checked={members.includes(u.id)}
                        onCheckedChange={(c) => setMembers((m) => (c ? [...m, u.id] : m.filter((x) => x !== u.id)))}
                      />
                      <Label htmlFor={`lab_m_${u.id}`} className="font-normal">
                        {u.name}
                      </Label>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">{t("labs.noTechnicians")}</p>
              )}
            </FieldSet>
            <Controller
              control={form.control}
              name="is_active"
              render={({ field }) => (
                <Field orientation="horizontal" className="rounded-lg border p-3">
                  <FieldContent>
                    <FieldLabel htmlFor="lab_active">{t("labs.fields.active")}</FieldLabel>
                    <FieldDescription>{t("labs.activeHint")}</FieldDescription>
                  </FieldContent>
                  <Switch id="lab_active" checked={field.value} onCheckedChange={field.onChange} />
                </Field>
              )}
            />
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="lab-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
