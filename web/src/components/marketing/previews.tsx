import { CheckCircle2, ClipboardCheck, CloudCheck, MapPin, Plus, Users } from "lucide-react";
import { cn } from "@/lib/utils";

// Illustrative previews of the product, built in HTML so they stay sharp and
// translated. Figures are examples only and contain no farmer data.

type PreviewText = {
  label: string;
  farmers: string;
  farms: string;
  responses: string;
  byRegion: string;
  recent: string;
  survey: string;
  visit: string;
  approved: string;
  waiting: string;
  correction: string;
};

const regions = [
  { name: "Arusha", value: 86 },
  { name: "Morogoro", value: 72 },
  { name: "Mbeya", value: 64 },
  { name: "Dodoma", value: 41 },
  { name: "Iringa", value: 35 },
];

function Status({ tone, children }: { tone: "success" | "warning" | "destructive"; children: React.ReactNode }) {
  const color = { success: "text-success border-success/40", warning: "text-warning border-warning/40", destructive: "text-destructive border-destructive/40" }[tone];
  const dot = { success: "bg-success", warning: "bg-warning", destructive: "bg-destructive" }[tone];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap", color)}>
      <span className={cn("size-1.5 rounded-full", dot)} />
      {children}
    </span>
  );
}

export function DashboardPreview({ text }: { text: PreviewText }) {
  const max = Math.max(...regions.map((r) => r.value));
  return (
    <figure aria-label={text.label} className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="flex items-center gap-1.5 border-b bg-muted px-4 py-2.5" aria-hidden>
        <span className="size-2.5 rounded-full bg-border" />
        <span className="size-2.5 rounded-full bg-border" />
        <span className="size-2.5 rounded-full bg-border" />
      </div>
      <div className="flex">
        <div className="hidden w-14 shrink-0 flex-col items-center gap-3 bg-primary py-4 sm:flex" aria-hidden>
          <span className="size-7 rounded-md bg-brand-accent" />
          {[Users, MapPin, ClipboardCheck].map((Icon, i) => (
            <span key={i} className={cn("flex size-8 items-center justify-center rounded-md text-sidebar-muted-foreground", i === 2 && "bg-sidebar-accent text-primary-foreground")}>
              <Icon className="size-4" />
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1 space-y-4 p-4">
          <div className="grid grid-cols-3 gap-2">
            {[
              [text.farmers, "1,248"],
              [text.farms, "932"],
              [text.responses, "184"],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border p-2.5">
                <p className="truncate text-[11px] text-muted-foreground">{label}</p>
                <p className="text-lg font-semibold text-primary tabular-nums">{value}</p>
              </div>
            ))}
          </div>
          <div className="rounded-lg border p-3">
            <p className="mb-2.5 text-xs font-medium">{text.byRegion}</p>
            <div className="space-y-1.5">
              {regions.map((r) => (
                <div key={r.name} className="flex items-center gap-2 text-[11px]">
                  <span className="w-16 shrink-0 text-muted-foreground">{r.name}</span>
                  <span className="h-2.5 flex-1">
                    <span className="block h-full rounded-r bg-brand-accent" style={{ width: `${(r.value / max) * 100}%` }} />
                  </span>
                  <span className="w-6 text-right tabular-nums">{r.value}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-lg border">
            <p className="border-b px-3 py-2 text-xs font-medium">{text.recent}</p>
            {[
              [text.survey, "HF-R-000412", <Status key="a" tone="success">{text.approved}</Status>],
              [text.survey, "HF-R-000411", <Status key="b" tone="warning">{text.waiting}</Status>],
              [text.visit, "HF-R-000409", <Status key="c" tone="destructive">{text.correction}</Status>],
            ].map(([title, code, status], i) => (
              <div key={i} className="flex items-center gap-2 border-b px-3 py-2 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs">{title}</p>
                  <p className="text-[11px] text-muted-foreground tabular-nums">{code}</p>
                </div>
                {status}
              </div>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}

type PhoneText = { label: string; title: string; synced: string; survey: string; visit: string; due: string; progress: string; sync: string };

export function PhonePreview({ text }: { text: PhoneText }) {
  return (
    <figure aria-label={text.label} className="mx-auto w-64 rounded-[2rem] border-8 border-primary bg-background shadow-sm">
      <div className="flex items-center justify-between rounded-t-[1.4rem] bg-primary px-4 pt-3 pb-3 text-primary-foreground">
        <span className="text-sm font-semibold">{text.title}</span>
        <span className="inline-flex items-center gap-1 rounded-full border border-success bg-card px-2 py-0.5 text-[10px] font-medium text-foreground">
          <CloudCheck className="size-3 text-success" aria-hidden />
          {text.synced}
        </span>
      </div>
      <div className="space-y-2 p-3">
        {[
          { title: text.survey, meta: text.progress, done: false },
          { title: text.visit, meta: text.due, done: false },
          { title: text.survey, meta: text.sync, done: true },
        ].map((card, i) => (
          <div key={i} className="rounded-lg border bg-card p-3">
            <p className="text-xs font-semibold">{card.title}</p>
            <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
              {card.done ? <CheckCircle2 className="size-3 text-success" aria-hidden /> : null}
              {card.meta}
            </p>
          </div>
        ))}
        <div className="flex h-10 items-center justify-center rounded-lg bg-primary text-xs font-semibold text-primary-foreground" aria-hidden><Plus className="size-4" /></div>
      </div>
      <div className="grid grid-cols-4 gap-1 rounded-b-[1.4rem] border-t px-2 py-2.5" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cn("mx-auto h-1.5 w-6 rounded-full", i === 0 ? "bg-brand-accent" : "bg-border")} />
        ))}
      </div>
    </figure>
  );
}
