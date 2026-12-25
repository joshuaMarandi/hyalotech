"use client";

import { useEffect, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Controller, useForm, type Resolver, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { FormFieldError } from "@/components/shared/form-field-error";
import { useSession } from "@/components/providers/session-provider";
import { useRegions } from "@/hooks/use-reference";
import { createClient } from "@/lib/supabase/client";
import type { UserListRow } from "@/lib/datasets";
import type { RoleKey } from "@/lib/types";
import { createUserSchema, updateUserSchema, type CreateUserInput, type UpdateUserInput } from "@/lib/validation";

const NO_REGION = "none";

function useAssignableRoles(enabled: boolean) {
  return useQuery({
    queryKey: ["assignable-roles"],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await createClient().rpc("assignable_roles");
      if (error) throw error;
      return data;
    },
  });
}

type FormValues = CreateUserInput & UpdateUserInput;

const empty: FormValues = {
  full_name: "",
  email: "",
  phone: "",
  role_key: "field_officer",
  region_id: null,
  is_active: true,
  password: "",
};

/** Create a user with an initial password, or edit role, region, status and password. */
export function UserFormDialog({
  open,
  onOpenChange,
  user,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: UserListRow | null;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const { userId } = useSession();
  const [pending, startTransition] = useTransition();
  const editing = Boolean(user?.id);
  const isSelf = editing && user?.id === userId;
  const roles = useAssignableRoles(open);
  const regions = useRegions();

  const form = useForm<FormValues>({
    // One form for both modes: the create schema adds email, the edit schema adds
    // is_active, so each resolver is widened to the shared value type.
    resolver: (editing ? zodResolver(updateUserSchema) : zodResolver(createUserSchema)) as unknown as Resolver<FormValues>,
    defaultValues: empty,
  });
  const { errors } = form.formState;

  useEffect(() => {
    if (!open) return;
    form.reset(
      user
        ? {
            full_name: user.full_name ?? "",
            email: user.email ?? "",
            phone: user.phone ?? "",
            role_key: (user.role_key ?? "field_officer") as RoleKey,
            region_id: user.region_id,
            is_active: user.is_active ?? true,
            password: "",
          }
        : empty,
    );
  }, [open, user, form]);

  const onSubmit = form.handleSubmit((v) =>
    startTransition(async () => {
      const body = editing
        ? { full_name: v.full_name, phone: v.phone, role_key: v.role_key, region_id: v.region_id, is_active: v.is_active, password: v.password }
        : { full_name: v.full_name, email: v.email, phone: v.phone, role_key: v.role_key, region_id: v.region_id, password: v.password };
      const res = await fetch(editing ? `/api/v1/users/${user!.id}` : "/api/v1/users", {
        method: editing ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: { code: string; message: string } };
      if (!res.ok) {
        if (json.error?.code === "conflict") form.setError("email", { message: t("users.emailTaken") });
        else toast.error(json.error?.message ?? t("common.somethingWrong"));
        return;
      }
      toast.success(editing ? t("users.updated") : t("users.created"));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      onOpenChange(false);
    }),
  );

  const roleOptions = roles.data ?? [];
  const currentRole = useWatch({ control: form.control, name: "role_key" });
  const roleKnown = roleOptions.some((r) => r.key === currentRole);

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? t("users.editTitle", { name: user?.full_name || user?.email || "" }) : t("users.addTitle")}</DialogTitle>
          <DialogDescription>{editing ? user?.email : t("users.addDescription")}</DialogDescription>
        </DialogHeader>
        <form id="user-form" onSubmit={onSubmit} noValidate>
          <FieldGroup className="gap-4">
            <Field data-invalid={Boolean(errors.full_name)}>
              <FieldLabel htmlFor="u_full_name">{t("users.fields.fullName")} *</FieldLabel>
              <Input id="u_full_name" aria-invalid={Boolean(errors.full_name)} {...form.register("full_name")} />
              <FormFieldError error={errors.full_name} />
            </Field>
            {!editing ? (
              <Field data-invalid={Boolean(errors.email)}>
                <FieldLabel htmlFor="u_email">{t("users.fields.email")} *</FieldLabel>
                <Input id="u_email" type="email" autoComplete="off" aria-invalid={Boolean(errors.email)} {...form.register("email")} />
                <FormFieldError error={errors.email} />
              </Field>
            ) : null}
            <Field data-invalid={Boolean(errors.phone)}>
              <FieldLabel htmlFor="u_phone">{t("users.fields.phone")}</FieldLabel>
              <Input id="u_phone" type="tel" placeholder="+255" aria-invalid={Boolean(errors.phone)} {...form.register("phone")} />
              <FormFieldError error={errors.phone} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Controller
                control={form.control}
                name="role_key"
                render={({ field }) => (
                  <Field data-invalid={Boolean(errors.role_key)}>
                    <FieldLabel htmlFor="u_role">{t("users.fields.role")} *</FieldLabel>
                    <Select value={field.value} onValueChange={field.onChange} disabled={isSelf || (editing && !roleKnown && !roles.isPending)}>
                      <SelectTrigger id="u_role" className="w-full">
                        <SelectValue placeholder={t("common.select")}>{roleKnown ? undefined : user?.role_name}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {roleOptions.map((r) => (
                          <SelectItem key={r.id} value={r.key}>
                            {t(`roles.${r.key as RoleKey}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {isSelf ? <FieldDescription>{t("users.ownRoleHint")}</FieldDescription> : <FormFieldError error={errors.role_key} />}
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="region_id"
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="u_region">{t("geo.region")}</FieldLabel>
                    <Select value={field.value ? String(field.value) : NO_REGION} onValueChange={(v) => field.onChange(v === NO_REGION ? null : Number(v))}>
                      <SelectTrigger id="u_region" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_REGION}>{t("users.allRegions")}</SelectItem>
                        {(regions.data ?? []).map((r) => (
                          <SelectItem key={r.id} value={String(r.id)}>
                            {r.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              />
            </div>
            <Field data-invalid={Boolean(errors.password)}>
              <FieldLabel htmlFor="u_password">{editing ? t("users.fields.newPassword") : t("users.fields.initialPassword")}{editing ? "" : " *"}</FieldLabel>
              <Input id="u_password" type="password" autoComplete="new-password" aria-invalid={Boolean(errors.password)} {...form.register("password")} />
              {errors.password ? (
                <FormFieldError error={errors.password} />
              ) : (
                <FieldDescription>{editing ? t("users.newPasswordHint") : t("users.initialPasswordHint")}</FieldDescription>
              )}
            </Field>
            {editing ? (
              <Controller
                control={form.control}
                name="is_active"
                render={({ field }) => (
                  <Field orientation="horizontal" className="rounded-lg border p-3">
                    <FieldContent>
                      <FieldLabel htmlFor="u_active">{t("users.fields.active")}</FieldLabel>
                      <FieldDescription>{isSelf ? t("users.ownStatusHint") : t("users.activeHint")}</FieldDescription>
                    </FieldContent>
                    <Switch id="u_active" checked={field.value} onCheckedChange={field.onChange} disabled={isSelf} />
                  </Field>
                )}
              />
            ) : null}
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="user-form" disabled={pending}>
            {pending ? <Spinner /> : null}
            {editing ? t("common.save") : t("users.add")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
