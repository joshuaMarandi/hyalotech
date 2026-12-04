"use client";

import { useDeferredValue, useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { createClient } from "@/lib/supabase/client";
import { escapeSearch } from "@/lib/list";
import { cn } from "@/lib/utils";

export type FarmerOption = { id: string; farmer_code: string; full_name: string; village_name: string | null };

/** Server-side searchable farmer selector (only farmers the user may see). */
export function FarmerPicker({
  id,
  value,
  onChange,
  invalid,
  disabled,
}: {
  id?: string;
  value: FarmerOption | null;
  onChange: (farmer: FarmerOption | null) => void;
  invalid?: boolean;
  disabled?: boolean;
}) {
  const t = useTranslations("farmers");
  const tc = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search);

  const results = useQuery({
    queryKey: ["farmer-picker", q],
    enabled: open,
    queryFn: async () => {
      let query = createClient()
        .from("farmers_list")
        .select("id, farmer_code, full_name, village_name")
        .is("deleted_at", null)
        .order("full_name")
        .limit(20);
      const term = escapeSearch(q);
      if (term) query = query.or(`full_name.ilike.%${term}%,farmer_code.ilike.%${term}%,phone.ilike.%${term}%`);
      const { data, error } = await query;
      if (error) throw error;
      return data as FarmerOption[];
    },
  });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          disabled={disabled}
          className="w-full justify-between font-normal"
        >
          <span className={cn("truncate", !value && "text-muted-foreground")}>
            {value ? `${value.full_name} (${value.farmer_code})` : t("pickFarmer")}
          </span>
          <ChevronsUpDown aria-hidden className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput value={search} onValueChange={setSearch} placeholder={t("searchPlaceholder")} />
          <CommandList>
            {results.isFetching && !results.data ? (
              <div className="flex justify-center p-4">
                <Spinner />
              </div>
            ) : (
              <CommandEmpty>{tc("noResults")}</CommandEmpty>
            )}
            <CommandGroup>
              {(results.data ?? []).map((f) => (
                <CommandItem
                  key={f.id}
                  value={f.id}
                  onSelect={() => {
                    onChange(f);
                    setOpen(false);
                  }}
                >
                  <Check aria-hidden className={cn(value?.id === f.id ? "opacity-100" : "opacity-0")} />
                  <div className="min-w-0">
                    <div className="truncate">{f.full_name}</div>
                    <div className="text-xs text-muted-foreground">
                      {f.farmer_code}
                      {f.village_name ? `, ${f.village_name}` : ""}
                    </div>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
