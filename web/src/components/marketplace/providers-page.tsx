"use client";

import { useState, useTransition } from "react";
import {
  Check,
  Handshake,
  Landmark,
  Link2,
  Send,
  Undo2,
  X,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createColumnHelper } from "@tanstack/react-table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge, type StatusTone } from "@/components/shared/status-badge";
import { CrudPage, type Translate } from "@/components/shared/crud/crud-page";
import type { FieldSpec } from "@/components/shared/crud/record-form-dialog";
import {
  dataTableFeatures,
  type DataTableColumn,
} from "@/components/shared/data-table/data-table";
import {
  FarmerPicker,
  type FarmerOption,
} from "@/components/forms/farmer-picker";
import { useCan, useSession } from "@/components/providers/session-provider";
import { txt } from "@/components/finance/shared";
import { useRegions } from "@/hooks/use-reference";
import {
  linkagesDataset,
  providersDataset,
  type LinkageRow,
  type ProviderRow,
} from "@/lib/datasets";
import { scopeOf } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/client";
import {
  DEALER_STATUSES,
  LINK_PURPOSES,
  LINK_STATUSES,
  PROVIDER_KINDS,
  PROVIDER_SERVICES,
  providerSchema,
} from "@/lib/validation";
import { statusTone, useRoleUsers } from "./dealers-page";

const pcol = createColumnHelper<typeof dataTableFeatures, ProviderRow>();
const lcol = createColumnHelper<typeof dataTableFeatures, LinkageRow>();
const linkTone: Record<string, StatusTone> = {
  pending: "warning",
  consented: "success",
  declined: "danger",
  withdrawn: "neutral",
  revoked: "neutral",
};

/** Financial institutions and their links to farmers (FR-FIN-09). */
export function ProvidersPage({
  mode = "list",
}: { mode?: "list" | "dialog" | "page" } = {}) {
  const t = useTranslations() as unknown as Translate;
  const format = useFormatter();
  const { permissions, role } = useSession();
  const isAdmin = scopeOf(permissions, "financial_providers", "edit") === "all";
  const isProvider = role === "financial_provider";
  // Farmers and staff who may edit a farmer can apply on the farmer's behalf.
  const canApply = useCan("farmers", "edit");
  const regions = useRegions();
  const owners = useRoleUsers("financial_provider", isAdmin);
  const [tab, setTab] = useState<"institutions" | "links">("institutions");
  const [apply, setApply] = useState<ProviderRow | null>(null);
  const [request, setRequest] = useState(false);
  const kinds = PROVIDER_KINDS.map((k) => ({
    value: k,
    label: t(`providers.kinds.${k}`),
  }));
  const services = PROVIDER_SERVICES.map((s) => ({
    value: s,
    label: t(`providers.services.${s}`),
  }));
  const statuses = DEALER_STATUSES.map((s) => ({
    value: s,
    label: t(`dealers.statuses.${s}`),
  }));

  const providerColumns: DataTableColumn<ProviderRow>[] = [
    pcol.accessor("name", {
      header: t("providers.fields.name"),
      cell: (c) => (
        <div className="min-w-40">
          <div className="font-medium">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">
            {t(`providers.kinds.${c.row.original.kind}`)}
          </div>
        </div>
      ),
    }),
    pcol.accessor("services", {
      header: t("providers.fields.services"),
      cell: (c) => (
        <span className="text-sm">
          {(c.getValue() ?? [])
            .map((s: string) => t(`providers.services.${s}`))
            .join(", ")}
        </span>
      ),
    }),
    pcol.accessor("phone", {
      header: t("providers.fields.contact"),
      cell: (c) => (
        <div className="text-sm">
          <div>{c.row.original.contact_name}</div>
          <div className="text-xs text-muted-foreground">
            {[c.getValue(), c.row.original.email].filter(Boolean).join(" · ")}
          </div>
        </div>
      ),
    }),
    pcol.accessor("region_name", {
      header: t("providers.fields.region"),
      cell: (c) => <span className="text-sm">{c.getValue()}</span>,
    }),
    pcol.accessor("linked_farmers", {
      header: t("providers.fields.linked"),
      cell: (c) => <span className="tabular-nums">{c.getValue()}</span>,
    }),
    pcol.accessor("status", {
      header: t("providers.fields.status"),
      cell: (c) => (
        <StatusBadge tone={statusTone[c.getValue()] ?? "neutral"}>
          {t(`dealers.statuses.${c.getValue()}`)}
        </StatusBadge>
      ),
    }),
  ];

  const fields: FieldSpec[] = [
    {
      name: "name",
      label: t("providers.fields.name"),
      type: "text",
      required: true,
    },
    {
      name: "kind",
      label: t("providers.fields.kind"),
      type: "select",
      options: kinds,
      required: true,
    },
    ...(isAdmin
      ? ([
          {
            name: "owner_profile_id",
            label: t("providers.fields.owner"),
            type: "select",
            options: owners.data ?? [],
            allowNone: t("dealers.noOwner"),
            hint: t("providers.ownerHint"),
          },
          {
            name: "status",
            label: t("providers.fields.status"),
            type: "select",
            options: statuses,
            required: true,
          },
        ] as FieldSpec[])
      : []),
    {
      name: "services",
      label: t("providers.fields.services"),
      type: "multi",
      options: services,
      span: "full",
    },
    {
      name: "contact_name",
      label: t("providers.fields.contact"),
      type: "text",
      span: "third",
    },
    {
      name: "phone",
      label: t("providers.fields.phone"),
      type: "tel",
      span: "third",
    },
    {
      name: "email",
      label: t("providers.fields.email"),
      type: "email",
      span: "third",
    },
    {
      name: "website",
      label: t("providers.fields.website"),
      type: "url",
      placeholder: "https://",
    },
    { name: "region_id", label: t("providers.fields.region"), type: "region" },
    {
      name: "address",
      label: t("providers.fields.address"),
      type: "text",
      span: "full",
    },
    {
      name: "description",
      label: t("providers.fields.description"),
      type: "textarea",
      rows: 3,
      span: "full",
    },
  ];

  const linkColumns: DataTableColumn<LinkageRow>[] = [
    lcol.accessor("request_code", {
      header: t("providers.links.fields.code"),
      cell: (c) => (
        <div>
          <div className="font-mono text-xs">{c.getValue()}</div>
          <div className="text-xs text-muted-foreground">
            {c.row.original.created_at
              ? format.dateTime(new Date(c.row.original.created_at), {
                  dateStyle: "medium",
                })
              : ""}
          </div>
        </div>
      ),
    }),
    lcol.accessor("provider_name", {
      header: t("providers.fields.name"),
      cell: (c) => <span className="text-sm">{c.getValue()}</span>,
    }),
    lcol.accessor("farmer_code", {
      header: t("providers.links.fields.farmer"),
      cell: (c) => (
        <div className="text-sm">
          <div className="font-medium">
            {c.row.original.farmer_name ?? (
              <span className="text-muted-foreground">
                {t("providers.links.hiddenUntilConsent")}
              </span>
            )}
          </div>
          <div className="text-xs text-muted-foreground">{c.getValue()}</div>
        </div>
      ),
    }),
    lcol.accessor("purpose", {
      header: t("providers.links.fields.purpose"),
      cell: (c) => (
        <div className="text-sm">
          <div>{t(`providers.services.${c.getValue()}`)}</div>
          <div className="max-w-56 truncate text-xs text-muted-foreground">
            {c.row.original.message}
          </div>
        </div>
      ),
    }),
    lcol.accessor("status", {
      header: t("providers.links.fields.status"),
      cell: (c) => (
        <div>
          <StatusBadge tone={linkTone[c.getValue()] ?? "neutral"}>
            {t(`providers.links.statuses.${c.getValue()}`)}
          </StatusBadge>
          <div className="text-xs text-muted-foreground">
            {t(`providers.links.initiated.${c.row.original.initiated_by}`)}
          </div>
        </div>
      ),
    }),
  ];

  return (
    <>
      {mode === "list" ? (
        <Tabs
          value={tab}
          onValueChange={(v) => setTab(v as "institutions" | "links")}
          className="mb-4"
        >
          <TabsList>
            <TabsTrigger value="institutions">
              {t("providers.tabs.institutions")}
            </TabsTrigger>
            <TabsTrigger value="links">{t("providers.tabs.links")}</TabsTrigger>
          </TabsList>
        </Tabs>
      ) : null}
      {tab === "institutions" || mode !== "list" ? (
        <CrudPage
          mode={mode}
          newRoute
          title={t("nav.financialProviders")}
          prefix="providers"
          icon={Landmark}
          module="financial_providers"
          table="financial_providers"
          dataset={providersDataset}
          datasetKey="financial-providers"
          columns={providerColumns}
          sortable={["name", "linked_farmers"]}
          filters={[
            { key: "kind", label: t("providers.fields.kind"), options: kinds },
            {
              key: "service",
              label: t("providers.fields.services"),
              options: services,
            },
            {
              key: "region",
              label: t("geo.region"),
              options: (regions.data ?? []).map((r) => ({
                value: String(r.id),
                label: r.name,
              })),
            },
          ]}
          rowActions={(r) =>
            canApply && !isProvider && r.status === "active" ? (
              <DropdownMenuItem onSelect={() => setApply(r)}>
                <Handshake aria-hidden />
                {t("providers.links.apply")}
              </DropdownMenuItem>
            ) : null
          }
          form={{
            wide: true,
            fields,
            schema: providerSchema,
            toValues: (r) => ({
              name: r?.name ?? "",
              kind: r?.kind ?? "bank",
              owner_profile_id: r?.owner_profile_id ?? "",
              services: r?.services ?? ["loan"],
              contact_name: r?.contact_name ?? "",
              phone: r?.phone ?? "",
              email: r?.email ?? "",
              website: r?.website ?? "",
              region_id: r?.region_id ? String(r.region_id) : "",
              address: r?.address ?? "",
              description: r?.description ?? "",
              status: r?.status ?? "active",
            }),
            toRow: (v, r) => ({
              name: txt(v.name),
              kind: v.kind,
              ...(isAdmin
                ? {
                    owner_profile_id: txt(v.owner_profile_id),
                    status: v.status,
                  }
                : {
                    owner_profile_id: r?.owner_profile_id ?? null,
                    status: r?.status ?? "active",
                  }),
              services: Array.isArray(v.services) ? v.services : [],
              contact_name: txt(v.contact_name),
              phone: txt(v.phone),
              email: txt(v.email),
              website: txt(v.website),
              region_id: v.region_id ? Number(v.region_id) : null,
              address: txt(v.address),
              description: txt(v.description),
              // Set by the database; present only for the insert type.
              provider_code: r?.provider_code ?? "",
            }),
          }}
        />
      ) : (
        <LinksTab
          columns={linkColumns}
          onRequest={isProvider || isAdmin ? () => setRequest(true) : undefined}
        />
      )}
      <ApplyDialog provider={apply} onClose={() => setApply(null)} />
      <RequestDialog open={request} onOpenChange={setRequest} />
    </>
  );
}

function LinksTab({
  columns,
  onRequest,
}: {
  columns: DataTableColumn<LinkageRow>[];
  onRequest?: () => void;
}) {
  const t = useTranslations() as unknown as Translate;
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();

  const decide = (r: LinkageRow, decision: string) =>
    startTransition(async () => {
      const { error } = await createClient().rpc("decide_linkage", {
        p_id: r.id!,
        p_decision: decision,
      });
      if (error) return void toast.error(error.message);
      toast.success(t(`providers.links.done.${decision}`));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
    });

  return (
    <CrudPage
      title={t("providers.links.title")}
      prefix="providers.links"
      icon={Link2}
      module="financial_providers"
      table="linkage_requests"
      dataset={linkagesDataset}
      datasetKey="linkage-requests"
      noArchive
      columns={columns}
      sortable={["created_at", "provider_name"]}
      above={
        onRequest ? (
          <div className="-mt-2 mb-2 flex justify-end">
            <Button size="sm" onClick={onRequest}>
              <Send aria-hidden />
              {t("providers.links.request")}
            </Button>
          </div>
        ) : null
      }
      filters={[
        {
          key: "status",
          label: t("providers.links.fields.status"),
          options: LINK_STATUSES.map((s) => ({
            value: s,
            label: t(`providers.links.statuses.${s}`),
          })),
        },
        {
          key: "purpose",
          label: t("providers.links.fields.purpose"),
          options: LINK_PURPOSES.map((p) => ({
            value: p,
            label: t(`providers.services.${p}`),
          })),
        },
      ]}
      rowActions={(r) => (
        <>
          {r.can_answer && r.status === "pending" ? (
            <>
              <DropdownMenuItem
                disabled={pending}
                onSelect={() => decide(r, "consented")}
              >
                <Check aria-hidden />
                {t("providers.links.consent")}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={pending}
                onSelect={() => decide(r, "declined")}
              >
                <X aria-hidden />
                {t("providers.links.decline")}
              </DropdownMenuItem>
            </>
          ) : null}
          {r.can_answer && r.status === "consented" ? (
            <DropdownMenuItem
              disabled={pending}
              onSelect={() => decide(r, "revoked")}
            >
              <Undo2 aria-hidden />
              {t("providers.links.revoke")}
            </DropdownMenuItem>
          ) : null}
          {r.is_provider_side && r.status === "pending" ? (
            <DropdownMenuItem
              disabled={pending}
              onSelect={() => decide(r, "withdrawn")}
            >
              <Undo2 aria-hidden />
              {t("providers.links.withdraw")}
            </DropdownMenuItem>
          ) : null}
        </>
      )}
    />
  );
}

/** The farmer side applies to an institution; the link is consented at once. */
function ApplyDialog({
  provider,
  onClose,
}: {
  provider: ProviderRow | null;
  onClose: () => void;
}) {
  const t = useTranslations() as unknown as Translate;
  const queryClient = useQueryClient();
  const { role, userId } = useSession();
  const [pending, startTransition] = useTransition();
  const [farmer, setFarmer] = useState<FarmerOption | null>(null);
  const [purpose, setPurpose] = useState("loan");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  const own = useQuery({
    queryKey: ["own-farmer", userId],
    enabled: provider !== null && role === "farmer",
    queryFn: async () => {
      const { data, error: e } = await createClient()
        .from("farmers")
        .select("id, farmer_code, full_name")
        .eq("profile_id", userId)
        .is("deleted_at", null)
        .limit(1);
      if (e) throw e;
      return data[0] ? { ...data[0], village_name: null } : null;
    },
  });
  const who = role === "farmer" ? (own.data ?? null) : farmer;

  const submit = () =>
    startTransition(async () => {
      setError(null);
      if (!who || !provider?.id) return setError(t("orders.needFarmer"));
      const { error: e } = await createClient().rpc("apply_to_provider", {
        p_provider_id: provider.id,
        p_farmer_id: who.id,
        p_purpose: purpose,
        p_message: message.trim() || undefined,
      });
      if (e) return setError(e.message);
      toast.success(t("providers.links.applied"));
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      onClose();
    });

  return (
    <Dialog
      open={provider !== null}
      onOpenChange={(o) => !o && !pending && onClose()}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {t("providers.links.applyTitle", { name: provider?.name ?? "" })}
          </DialogTitle>
          <DialogDescription>
            {t("providers.links.applyDescription")}
          </DialogDescription>
        </DialogHeader>
        <FieldGroup className="gap-4">
          {role !== "farmer" ? (
            <Field>
              <FieldLabel htmlFor="ap_farmer">
                {t("providers.links.fields.farmer")} *
              </FieldLabel>
              <FarmerPicker
                id="ap_farmer"
                value={farmer}
                onChange={setFarmer}
              />
              <FieldDescription>
                {t("providers.links.staffConsentHint")}
              </FieldDescription>
            </Field>
          ) : null}
          <PurposeSelect value={purpose} onChange={setPurpose} />
          <Field>
            <FieldLabel htmlFor="ap_msg">
              {t("providers.links.fields.message")}
            </FieldLabel>
            <Textarea
              id="ap_msg"
              rows={3}
              maxLength={500}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </Field>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button disabled={pending} onClick={submit}>
            {pending ? <Spinner /> : null}
            {t("providers.links.applyConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** An institution asks to be linked to a farmer by farmer ID. */
function RequestDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const t = useTranslations() as unknown as Translate;
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();
  const [provider, setProvider] = useState("");
  const [code, setCode] = useState("");
  const [purpose, setPurpose] = useState("loan");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mine = useQuery({
    queryKey: ["provider-options"],
    enabled: open,
    queryFn: async () => {
      const { data, error: e } = await createClient()
        .from("financial_providers")
        .select("id, name")
        .eq("status", "active")
        .is("deleted_at", null)
        .order("name");
      if (e) throw e;
      return data;
    },
  });
  const chosen = provider || (mine.data?.length === 1 ? mine.data[0].id : "");

  const submit = () =>
    startTransition(async () => {
      setError(null);
      if (!chosen || !/^HF-F-\d{6}$/i.test(code.trim()))
        return setError(t("providers.links.badCode"));
      const { error: e } = await createClient().rpc("request_linkage", {
        p_provider_id: chosen,
        p_farmer_code: code.trim().toUpperCase(),
        p_purpose: purpose,
        p_message: message.trim() || undefined,
      });
      if (e) return setError(e.message);
      toast.success(t("providers.links.requested"));
      setCode("");
      setMessage("");
      await queryClient.invalidateQueries({ queryKey: ["list"] });
      onOpenChange(false);
    });

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("providers.links.requestTitle")}</DialogTitle>
          <DialogDescription>
            {t("providers.links.requestDescription")}
          </DialogDescription>
        </DialogHeader>
        <FieldGroup className="gap-4">
          {(mine.data?.length ?? 0) > 1 ? (
            <Field>
              <FieldLabel htmlFor="rq_provider">
                {t("providers.fields.name")} *
              </FieldLabel>
              <Select value={provider} onValueChange={setProvider}>
                <SelectTrigger id="rq_provider" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(mine.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          <Field>
            <FieldLabel htmlFor="rq_code">
              {t("providers.links.fields.farmerCode")} *
            </FieldLabel>
            <Input
              id="rq_code"
              placeholder="HF-F-000123"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <FieldDescription>{t("providers.links.codeHint")}</FieldDescription>
          </Field>
          <PurposeSelect value={purpose} onChange={setPurpose} />
          <Field>
            <FieldLabel htmlFor="rq_msg">
              {t("providers.links.fields.message")}
            </FieldLabel>
            <Textarea
              id="rq_msg"
              rows={3}
              maxLength={500}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </Field>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </FieldGroup>
        <DialogFooter>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            {t("common.cancel")}
          </Button>
          <Button disabled={pending} onClick={submit}>
            {pending ? <Spinner /> : null}
            {t("providers.links.send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PurposeSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const t = useTranslations() as unknown as Translate;
  return (
    <Field>
      <FieldLabel htmlFor="lk_purpose">
        {t("providers.links.fields.purpose")} *
      </FieldLabel>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id="lk_purpose" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {LINK_PURPOSES.map((p) => (
            <SelectItem key={p} value={p}>
              {t(`providers.services.${p}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
