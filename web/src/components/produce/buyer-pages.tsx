"use client";

import { TzDistrictPick, TzRegionPick } from "@/components/forms/tz-location";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Boxes, CheckCircle2, ClipboardList, Handshake, MapPinned, Package, Scale, Search, Users, Wallet, Wheat } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { FormFieldError } from "@/components/shared/form-field-error";
import { useMoney } from "@/components/finance/shared";
import { useSession } from "@/components/providers/session-provider";
import { useCrops } from "@/hooks/use-reference";
import type { ListingRow } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/client";
import { BUYER_TYPES, buyerProfileSchema, type BuyerProfileInput } from "@/lib/validation";
import { InquiriesPage } from "./inquiries-page";
import { ListingGrid } from "./market-page";
import { ProduceOrdersPage } from "./orders-page";
import { useKg } from "./shared";

const NONE = "none";

type Dash = {
  listings: number;
  available_kg: number;
  verified_farmers: number;
  regions: number;
  open_requests: number;
  orders_in_progress: number;
  completed: number;
  procurement_tzs: number;
  aggregators: number;
  ordered_kg: number;
  completed_kg: number;
  available_by_crop: { crop: string; name_en: string | null; name_sw: string | null; kg: number; listings: number }[];
  my_by_crop: { crop: string; name_en: string | null; name_sw: string | null; kg: number; tzs: number }[];
  monthly: { month: string; kg: number; tzs: number }[];
};

/** Buyer dashboard: marketplace supply, the buyer's own requests and orders, search and recent produce. */
export function BuyerDashboard() {
  const t = useTranslations("produce.dashboard");
  const tn = useTranslations("nav");
  const kg = useKg();
  const money = useMoney();
  const router = useRouter();
  const [q, setQ] = useState("");
  const dash = useQuery({
    queryKey: ["buyer-dashboard"],
    queryFn: async () => {
      const { data, error } = await createClient().rpc("buyer_dashboard");
      if (error) throw error;
      return data as unknown as Dash | null;
    },
  });
  const recent = useQuery({
    queryKey: ["market-listings", "recent"],
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("produce_listings_list")
        .select("*")
        .eq("status", "published")
        .gt("available_kg", 0)
        .order("created_at", { ascending: false })
        .limit(6);
      if (error) throw error;
      return data as ListingRow[];
    },
  });
  const d = dash.data;
  const v = (n: number | undefined, f: (x: number) => string = (x) => String(x)) => (d ? f(Number(n ?? 0)) : <Skeleton className="h-8 w-20" />);

  return (
    <>
      <PageHeader
        title={tn("dashboard")}
        actions={
          <Button asChild>
            <Link href="/market/requests/new">{t("postRequest")}</Link>
          </Button>
        }
      />
      <form
        className="relative max-w-2xl"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          router.push(`/market${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`);
        }}
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchPlaceholder")} className="h-11 pl-9" aria-label={t("searchPlaceholder")} />
      </form>
      {dash.error ? <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{dash.error.message}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("listings")} icon={Wheat} value={v(d?.listings)} note={t("listingsNote")} href="/market" />
        <StatCard label={t("availableKg")} icon={Package} value={v(d?.available_kg, kg)} note={t("availableKgNote")} href="/market" />
        <StatCard label={t("verifiedFarmers")} icon={Users} value={v(d?.verified_farmers)} note={t("verifiedFarmersNote")} href="/market/suppliers" />
        <StatCard label={t("regions")} icon={MapPinned} value={v(d?.regions)} note={t("regionsNote")} href="/market/suppliers" />
        <StatCard label={t("openRequests")} icon={ClipboardList} value={v(d?.open_requests)} note={t("openRequestsNote")} href="/market/requests" />
        <StatCard label={t("ordersInProgress")} icon={Handshake} value={v(d?.orders_in_progress)} note={t("ordersInProgressNote")} href="/market/orders" />
        <StatCard label={t("completed")} icon={CheckCircle2} value={v(d?.completed)} note={t("completedNote")} href="/market/orders" />
        <StatCard label={t("procurement")} icon={Wallet} value={v(d?.procurement_tzs, (x) => money(x))} note={t("procurementNote")} />
        <StatCard label={t("aggregators")} icon={Boxes} value={v(d?.aggregators)} note={t("aggregatorsNote")} />
        <StatCard label={t("orderedKg")} icon={Scale} value={v(d?.ordered_kg, kg)} note={t("orderedKgNote", { completed: d ? kg(Number(d.completed_kg)) : "" })} href="/market/orders" />
      </div>
      {d ? <BuyerVolumes dash={d} /> : null}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-sm">{t("recent")}</CardTitle>
          <Button variant="link" size="sm" asChild>
            <Link href="/market">{t("seeAll")}</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {recent.error ? <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{recent.error.message}</p> : <ListingGrid rows={recent.data} loading={recent.isPending} limit={3} />}
        </CardContent>
      </Card>
    </>
  );
}

/** Crops available now, and the buyer's own volumes by month and by crop. */
function BuyerVolumes({ dash }: { dash: Dash }) {
  const t = useTranslations("produce.dashboard");
  const locale = useLocale();
  const format = useFormatter();
  const kg = useKg();
  const money = useMoney();
  const name = (r: { crop: string; name_en: string | null; name_sw: string | null }) => (locale === "sw" ? r.name_sw || r.name_en : r.name_en || r.name_sw) ?? r.crop;
  const maxAvail = Math.max(1, ...dash.available_by_crop.map((r) => Number(r.kg)));
  const maxMonth = Math.max(1, ...dash.monthly.map((m) => Number(m.kg)));
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("byCrop")}</CardTitle>
          <CardDescription>{t("byCropNote")}</CardDescription>
        </CardHeader>
        <CardContent>
          {dash.available_by_crop.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("nothingAvailable")}</p>
          ) : (
            <ul className="space-y-2">
              {dash.available_by_crop.slice(0, 8).map((r) => (
                <li key={r.crop}>
                  <Link href={`/market?crop=${r.crop}`} className="block rounded-md p-1 hover:bg-muted">
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="font-medium">{name(r)}</span>
                      <span className="text-muted-foreground tabular-nums">{kg(Number(r.kg))}</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-muted">
                      <div className="h-2 rounded-full bg-primary" style={{ width: `${(Number(r.kg) / maxAvail) * 100}%` }} />
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{t("listingCount", { count: Number(r.listings) })}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("monthly")}</CardTitle>
          <CardDescription>{t("monthlyNote")}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex h-40 items-end gap-2" role="list" aria-label={t("monthly")}>
            {dash.monthly.map((m) => (
              <div key={m.month} role="listitem" className="flex flex-1 flex-col items-center gap-1" title={`${kg(Number(m.kg))}, ${money(Number(m.tzs))}`}>
                <span className="text-[10px] text-muted-foreground tabular-nums">{Number(m.kg) > 0 ? kg(Number(m.kg)) : ""}</span>
                <div className="w-full rounded-t bg-primary/80" style={{ height: `${Math.max(2, (Number(m.kg) / maxMonth) * 100)}px` }} />
                <span className="text-xs text-muted-foreground">{format.dateTime(new Date(`${m.month}-01T00:00:00`), { month: "short" })}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("myByCrop")}</CardTitle>
          <CardDescription>{t("myByCropNote")}</CardDescription>
        </CardHeader>
        <CardContent>
          {dash.my_by_crop.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noPurchases")}</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs">
                  <th className="pb-1 font-bold">{t("crop")}</th>
                  <th className="pb-1 text-right font-bold">{t("volume")}</th>
                  <th className="pb-1 text-right font-bold">{t("value")}</th>
                </tr>
              </thead>
              <tbody>
                {dash.my_by_crop.map((r) => (
                  <tr key={r.crop} className="border-t">
                    <td className="py-1.5">{name(r)}</td>
                    <td className="py-1.5 text-right tabular-nums">{kg(Number(r.kg))}</td>
                    <td className="py-1.5 text-right tabular-nums">{money(Number(r.tzs))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** My orders, with the buyer's inquiries on a second tab. */
export function BuyerOrdersPage() {
  const t = useTranslations("produce");
  const tn = useTranslations("nav");
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = params.get("tab") === "inquiries" ? "inquiries" : "orders";
  return (
    <>
      <PageHeader title={tn("myOrders")} description={t("order.buyerDescription")} />
      <Tabs value={tab} onValueChange={(v) => router.replace(v === "inquiries" ? `${pathname}?tab=inquiries` : pathname, { scroll: false })}>
        <TabsList>
          <TabsTrigger value="orders">{t("order.tab")}</TabsTrigger>
          <TabsTrigger value="inquiries">{t("inquiry.tab")}</TabsTrigger>
        </TabsList>
      </Tabs>
      {tab === "orders" ? <ProduceOrdersPage side="buyer" embedded /> : <InquiriesPage side="buyer" embedded />}
    </>
  );
}

const emptyProfile = (): BuyerProfileInput => ({
  business_name: "",
  buyer_type: "",
  contact_person: "",
  phone: "",
  email: "",
  region_id: "",
  district_id: "",
  address: "",
  tin: "",
  crops: [],
  description: "",
});

function useBuyerProfile() {
  const { userId } = useSession();
  return useQuery({
    queryKey: ["buyer-profile", userId],
    queryFn: async () => {
      const { data, error } = await createClient().from("buyer_profiles").select("*").eq("profile_id", userId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/** The buyer's business profile. */
export function BusinessProfilePage() {
  const t = useTranslations("produce.profile");
  const tp = useTranslations("produce");
  const tc = useTranslations("common");
  const tn = useTranslations("nav");
  const { userId, role } = useSession();
  const qc = useQueryClient();
  const profile = useBuyerProfile();
  const crops = useCrops();
  const [pending, start] = useTransition();
  const form = useForm<BuyerProfileInput>({ resolver: zodResolver(buyerProfileSchema), defaultValues: emptyProfile() });
  const { errors } = form.formState;
  const regionId = useWatch({ control: form.control, name: "region_id" });

  useEffect(() => {
    const p = profile.data;
    if (!p) return;
    form.reset({
      business_name: p.business_name,
      buyer_type: p.buyer_type ?? "",
      contact_person: p.contact_person ?? "",
      phone: p.phone ?? "",
      email: p.email ?? "",
      region_id: p.region_id ? String(p.region_id) : "",
      district_id: p.district_id ? String(p.district_id) : "",
      address: p.address ?? "",
      tin: p.tin ?? "",
      crops: p.crops ?? [],
      description: p.description ?? "",
    });
  }, [profile.data, form]);

  const save = form.handleSubmit((v) =>
    start(async () => {
      const row = {
        profile_id: userId,
        business_name: v.business_name.trim(),
        buyer_type: v.buyer_type || null,
        contact_person: v.contact_person.trim() || null,
        phone: v.phone.trim() || null,
        email: v.email.trim() || null,
        region_id: v.region_id ? Number(v.region_id) : null,
        district_id: v.district_id ? Number(v.district_id) : null,
        address: v.address.trim() || null,
        tin: v.tin.trim() || null,
        crops: v.crops,
        description: v.description.trim() || null,
      };
      const { error } = await createClient().from("buyer_profiles").upsert(row as never, { onConflict: "profile_id" });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(t("saved"));
      void qc.invalidateQueries({ queryKey: ["buyer-profile"] });
    }),
  );

  if (profile.isPending) return <Skeleton className="h-96 w-full" />;
  const select = (name: "buyer_type" | "region_id" | "district_id", options: { value: string; label: string }[]) => (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => (
        <Select
          value={field.value || NONE}
          onValueChange={(v) => {
            field.onChange(v === NONE ? "" : v);
            if (name === "region_id") form.setValue("district_id", "");
          }}
        >
          <SelectTrigger id={`bp_${name}`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{tc("notSet")}</SelectItem>
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
  );

  return (
    <>
      <PageHeader title={tn("businessProfile")} />
      {profile.error ? <p className="rounded-lg bg-danger-bg p-3 text-sm text-danger">{profile.error.message}</p> : null}
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <CardTitle className="text-sm">{t("title")}</CardTitle>
          <span className="text-xs text-muted-foreground">
            {tp(`roleKinds.${role as "buyer"}`)} · {profile.data?.verified_at ? t("verified") : t("notVerified")}
          </span>
        </CardHeader>
        <CardContent>
          <form onSubmit={save} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" noValidate>
            <Field data-invalid={Boolean(errors.business_name)} className="sm:col-span-2">
              <FieldLabel htmlFor="bp_name">{t("businessName")} *</FieldLabel>
              <Input id="bp_name" {...form.register("business_name")} aria-invalid={Boolean(errors.business_name)} />
              <FormFieldError error={errors.business_name} />
            </Field>
            <Field>
              <FieldLabel htmlFor="bp_buyer_type">{tp("fields.buyerType")}</FieldLabel>
              {select("buyer_type", BUYER_TYPES.map((b) => ({ value: b, label: tp(`buyerTypes.${b}`) })))}
            </Field>
            <Field>
              <FieldLabel htmlFor="bp_contact">{t("contactPerson")}</FieldLabel>
              <Input id="bp_contact" {...form.register("contact_person")} />
              <FormFieldError error={errors.contact_person} />
            </Field>
            <Field data-invalid={Boolean(errors.phone)}>
              <FieldLabel htmlFor="bp_phone">{t("phone")}</FieldLabel>
              <Input id="bp_phone" type="tel" {...form.register("phone")} aria-invalid={Boolean(errors.phone)} />
              <FieldDescription>{t("phoneHint")}</FieldDescription>
              <FormFieldError error={errors.phone} />
            </Field>
            <Field data-invalid={Boolean(errors.email)}>
              <FieldLabel htmlFor="bp_email">{t("email")}</FieldLabel>
              <Input id="bp_email" type="email" {...form.register("email")} aria-invalid={Boolean(errors.email)} />
              <FormFieldError error={errors.email} />
            </Field>
            <Field>
              <FieldLabel htmlFor="bp_region_id">{tp("fields.region")}</FieldLabel>
              <Controller
                control={form.control}
                name="region_id"
                render={({ field }) => (
                  <TzRegionPick
                    id="bp_region_id"
                    value={field.value ? Number(field.value) : null}
                    allowNone={tc("notSet")}
                    onChange={(v) => {
                      field.onChange(v === null ? "" : String(v));
                      form.setValue("district_id", "");
                    }}
                  />
                )}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="bp_district_id">{tp("fields.district")}</FieldLabel>
              <Controller
                control={form.control}
                name="district_id"
                render={({ field }) => (
                  <TzDistrictPick
                    id="bp_district_id"
                    regionId={regionId ? Number(regionId) : null}
                    value={field.value ? Number(field.value) : null}
                    allowNone={tc("notSet")}
                    onChange={(v) => field.onChange(v === null ? "" : String(v))}
                  />
                )}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="bp_tin">{t("tin")}</FieldLabel>
              <Input id="bp_tin" {...form.register("tin")} />
              <FormFieldError error={errors.tin} />
            </Field>
            <Field className="sm:col-span-2 lg:col-span-3">
              <FieldLabel htmlFor="bp_address">{t("address")}</FieldLabel>
              <Input id="bp_address" {...form.register("address")} />
              <FormFieldError error={errors.address} />
            </Field>
            <Field className="sm:col-span-2 lg:col-span-3">
              <FieldLabel>{t("crops")}</FieldLabel>
              <Controller
                control={form.control}
                name="crops"
                render={({ field }) => (
                  <div className="flex flex-wrap gap-2" role="group" aria-label={t("crops")}>
                    {(crops.data ?? []).map((c) => {
                      const on = field.value.includes(c.code);
                      return (
                        <Button
                          key={c.code}
                          type="button"
                          size="sm"
                          variant={on ? "default" : "outline"}
                          className="rounded-full"
                          aria-pressed={on}
                          onClick={() => field.onChange(on ? field.value.filter((x) => x !== c.code) : [...field.value, c.code])}
                        >
                          {c.name}
                        </Button>
                      );
                    })}
                  </div>
                )}
              />
            </Field>
            <Field className="sm:col-span-2 lg:col-span-3">
              <FieldLabel htmlFor="bp_description">{t("description")}</FieldLabel>
              <Textarea id="bp_description" rows={3} {...form.register("description")} />
              <FormFieldError error={errors.description} />
            </Field>
            <div className="flex justify-end sm:col-span-2 lg:col-span-3">
              <Button type="submit" disabled={pending}>
                {pending ? tc("saving") : tc("save")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </>
  );
}

/** Buyer settings: which notifications to receive; language and password stay on the profile page. */
export function BuyerSettingsPage() {
  const t = useTranslations("produce.settings");
  const tn = useTranslations("nav");
  const { userId } = useSession();
  const qc = useQueryClient();
  const profile = useBuyerProfile();
  const [pending, start] = useTransition();
  const p = profile.data;

  const toggle = (key: "notify_matches" | "notify_replies", value: boolean) =>
    start(async () => {
      const { error } = await createClient().from("buyer_profiles").update({ [key]: value } as never).eq("profile_id", userId);
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(t("saved"));
      void qc.invalidateQueries({ queryKey: ["buyer-profile"] });
    });

  return (
    <>
      <PageHeader title={tn("buyerSettings")} />
      {profile.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : !p ? (
        <p className="rounded-lg bg-muted p-3 text-sm">
          {t("profileFirst")}{" "}
          <Link href="/market/profile" className="font-medium underline underline-offset-2">
            {tn("businessProfile")}
          </Link>
        </p>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("notifications")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {(
              [
                ["notify_matches", t("matches"), t("matchesHint")],
                ["notify_replies", t("replies"), t("repliesHint")],
              ] as const
            ).map(([key, label, hint]) => (
              <div key={key} className="flex items-start justify-between gap-4">
                <div>
                  <label htmlFor={`bs_${key}`} className="text-sm font-medium">
                    {label}
                  </label>
                  <p className="text-xs text-muted-foreground">{hint}</p>
                </div>
                <Switch id={`bs_${key}`} checked={Boolean(p[key])} disabled={pending} onCheckedChange={(v) => toggle(key, v)} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      <p className="text-sm text-muted-foreground">
        {t("languageNote")}{" "}
        <Link href="/profile" className="underline underline-offset-2">
          {t("openProfile")}
        </Link>
      </p>
    </>
  );
}
