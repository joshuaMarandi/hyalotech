"use client";

import { createContext, useContext, useEffect, useId } from "react";
import { useTranslations } from "next-intl";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const ALL = "__all__";

export type FilterChip = { label: string; value: string; clear: () => void };
type Registry = { set: (id: string, chip: FilterChip | null) => void };

/** Lets every filter inside a table's Filter popover show a removable chip when it is set. */
export const FilterRegistry = createContext<Registry | null>(null);

/** A single-value list filter. Empty value means "all". */
export function FilterSelect({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  const t = useTranslations("table");
  const id = useId();
  const registry = useContext(FilterRegistry);
  const valueLabel = value ? (options.find((o) => o.value === value)?.label ?? value) : null;

  useEffect(() => {
    if (!registry) return;
    registry.set(id, valueLabel ? { label, value: valueLabel, clear: () => onChange(undefined) } : null);
    return () => registry.set(id, null);
    // onChange is recreated by callers on every render; the chip only depends on what is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registry, id, label, valueLabel]);

  return (
    <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? undefined : v)}>
      <SelectTrigger size="sm" className={className ?? "w-full"} aria-label={label}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>
          {label}: {t("all")}
        </SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
