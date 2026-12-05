"use client";

import { useState } from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { usePestLibraryOptions } from "@/hooks/use-reference";
import { cn } from "@/lib/utils";

/** Multi-select of pest library entries (ids) with search. */
export function LibraryMultiSelect({ id, value, onChange }: { id?: string; value: string[]; onChange: (next: string[]) => void }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const library = usePestLibraryOptions();
  const name = (v: string) => library.data?.find((l) => l.id === v)?.name ?? v;
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button id={id} type="button" variant="outline" role="combobox" aria-expanded={open} className="w-full justify-between font-normal">
            <span className={cn("truncate", value.length === 0 && "text-muted-foreground")}>
              {value.length ? t("pesticides.targetsSelected", { count: value.length }) : t("pesticides.selectTargets")}
            </span>
            <ChevronsUpDown aria-hidden className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
          <Command>
            <CommandInput placeholder={t("common.search")} />
            <CommandList>
              <CommandEmpty>{t("common.noResults")}</CommandEmpty>
              <CommandGroup>
                {(library.data ?? []).map((l) => (
                  <CommandItem key={l.id} value={`${l.name} ${l.code}`} onSelect={() => toggle(l.id)}>
                    <Check aria-hidden className={cn(value.includes(l.id) ? "opacity-100" : "opacity-0")} />
                    <span className="flex-1">{l.name}</span>
                    <span className="text-xs text-muted-foreground">{t(`library.kinds.${l.kind as "pest"}`)}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {value.length ? (
        <div className="flex flex-wrap gap-1.5">
          {value.map((v) => (
            <Badge key={v} variant="neutral" className="gap-1 pr-1">
              {name(v)}
              <button type="button" className="rounded-sm p-0.5 hover:bg-background" aria-label={t("common.removeItem", { item: name(v) })} onClick={() => toggle(v)}>
                <X className="size-3" aria-hidden />
              </button>
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
}
