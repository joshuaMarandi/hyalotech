"use client";

import { useState } from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useCrops } from "@/hooks/use-reference";
import { cn } from "@/lib/utils";

/** Multi-select of crop codes with search. */
export function CropMultiSelect({
  id,
  value,
  onChange,
  invalid,
}: {
  id?: string;
  value: string[];
  onChange: (next: string[]) => void;
  invalid?: boolean;
}) {
  const t = useTranslations("farmers");
  const tc = useTranslations("common");
  const [open, setOpen] = useState(false);
  const crops = useCrops();
  const name = (code: string) => crops.data?.find((c) => c.code === code)?.name ?? code;
  const toggle = (code: string) => onChange(value.includes(code) ? value.filter((c) => c !== code) : [...value, code]);

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-invalid={invalid}
            className="w-full justify-between font-normal"
          >
            <span className={cn("truncate", value.length === 0 && "text-muted-foreground")}>
              {value.length ? t("cropsSelected", { count: value.length }) : t("selectCrops")}
            </span>
            <ChevronsUpDown aria-hidden className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
          <Command>
            <CommandInput placeholder={tc("search")} />
            <CommandList>
              <CommandEmpty>{tc("noResults")}</CommandEmpty>
              <CommandGroup>
                {(crops.data ?? []).map((c) => (
                  <CommandItem key={c.code} value={`${c.name} ${c.code}`} onSelect={() => toggle(c.code)}>
                    <Check aria-hidden className={cn(value.includes(c.code) ? "opacity-100" : "opacity-0")} />
                    {c.name}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {value.length ? (
        <div className="flex flex-wrap gap-1.5">
          {value.map((code) => (
            <Badge key={code} variant="neutral" className="gap-1 pr-1">
              {name(code)}
              <button
                type="button"
                className="rounded-sm p-0.5 hover:bg-background"
                aria-label={tc("removeItem", { item: name(code) })}
                onClick={() => toggle(code)}
              >
                <X className="size-3" aria-hidden />
              </button>
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
}
