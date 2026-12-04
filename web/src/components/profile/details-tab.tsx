"use client";

import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { FormFieldError } from "@/components/shared/form-field-error";
import { initials } from "@/components/layout/user-menu";
import { setAvatarPath, updateProfileDetails } from "@/lib/actions/profile";
import { createClient } from "@/lib/supabase/client";
import { profileDetailsSchema, type ProfileDetailsInput } from "@/lib/validation";
import type { RoleKey } from "@/lib/database.types";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const AVATAR_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export function DetailsTab({
  userId,
  email,
  roleKey,
  regionName,
  avatarUrl,
  defaults,
}: {
  userId: string;
  email: string;
  roleKey: RoleKey;
  regionName: string | null;
  avatarUrl: string | null;
  defaults: ProfileDetailsInput;
}) {
  const t = useTranslations();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [saving, startSaving] = useTransition();
  const [uploading, startUploading] = useTransition();

  const form = useForm<ProfileDetailsInput>({ resolver: zodResolver(profileDetailsSchema), defaultValues: defaults });
  const { errors, isDirty } = form.formState;

  const onSubmit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await updateProfileDetails(values);
      if (result.ok) {
        toast.success(t("profile.detailsSaved"));
        form.reset(values);
        router.refresh();
      } else {
        toast.error(t("common.somethingWrong"));
      }
    }),
  );

  const onFile = (file: File | undefined) => {
    if (!file) return;
    const ext = AVATAR_TYPES[file.type];
    if (!ext) return void toast.error(t("profile.photoWrongType"));
    if (file.size > MAX_AVATAR_BYTES) return void toast.error(t("profile.photoTooLarge"));

    startUploading(async () => {
      const path = `${userId}/avatar-${Date.now()}.${ext}`;
      const supabase = createClient();
      const { error } = await supabase.storage.from("avatars").upload(path, file, { contentType: file.type, upsert: false });
      if (error) return void toast.error(t("common.somethingWrong"));
      const result = await setAvatarPath(path);
      if (!result.ok) return void toast.error(t("common.somethingWrong"));
      toast.success(t("profile.photoUpdated"));
      router.refresh();
    });
  };

  const removePhoto = () =>
    startUploading(async () => {
      const result = await setAvatarPath(null);
      if (!result.ok) return void toast.error(t("common.somethingWrong"));
      toast.success(t("profile.photoRemoved"));
      router.refresh();
    });

  return (
    <Card>
      <form onSubmit={onSubmit} noValidate>
        <CardHeader>
          <CardTitle>{t("profile.tabs.details")}</CardTitle>
          <CardDescription>{t("common.requiredHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center gap-4">
            <Avatar className="size-16">
              {avatarUrl ? <AvatarImage src={avatarUrl} alt={t("profile.avatar")} /> : null}
              <AvatarFallback className="bg-primary text-lg text-primary-foreground">
                {initials(defaults.full_name, email)}
              </AvatarFallback>
            </Avatar>
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
                  {uploading ? <Spinner /> : <Camera aria-hidden />}
                  {t("profile.changePhoto")}
                </Button>
                {avatarUrl ? (
                  <Button type="button" variant="ghost" size="sm" disabled={uploading} onClick={removePhoto}>
                    <Trash2 aria-hidden />
                    {t("profile.removePhoto")}
                  </Button>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">{t("profile.photoHint")}</p>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                aria-label={t("profile.changePhoto")}
                onChange={(e) => {
                  onFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
          </div>

          <FieldGroup className="grid gap-4 md:grid-cols-2">
            <Field data-invalid={Boolean(errors.full_name)}>
              <FieldLabel htmlFor="full_name">{t("profile.fullName")} *</FieldLabel>
              <Input id="full_name" autoComplete="name" aria-invalid={Boolean(errors.full_name)} {...form.register("full_name")} />
              <FormFieldError error={errors.full_name} />
            </Field>
            <Field data-invalid={Boolean(errors.phone)}>
              <FieldLabel htmlFor="phone">{t("profile.phone")}</FieldLabel>
              <Input id="phone" type="tel" autoComplete="tel" aria-invalid={Boolean(errors.phone)} {...form.register("phone")} />
              {errors.phone ? <FormFieldError error={errors.phone} /> : <FieldDescription>{t("profile.phoneHint")}</FieldDescription>}
            </Field>
            <Field>
              <FieldLabel htmlFor="email">{t("profile.email")}</FieldLabel>
              <Input id="email" value={email} readOnly disabled />
              <FieldDescription>{t("profile.emailReadOnly")}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="role">{t("profile.role")}</FieldLabel>
              <Input id="role" value={t(`roles.${roleKey}`)} readOnly disabled />
            </Field>
            <Field>
              <FieldLabel htmlFor="region">{t("profile.region")}</FieldLabel>
              <Input id="region" value={regionName ?? t("common.notAvailable")} readOnly disabled />
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end border-t pt-6">
          <Button type="submit" disabled={saving || !isDirty}>
            {saving ? <Spinner /> : null}
            {saving ? t("common.saving") : t("common.save")}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
