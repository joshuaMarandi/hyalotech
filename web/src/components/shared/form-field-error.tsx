"use client";

import { useTranslations } from "next-intl";
import type { FieldError as RhfFieldError } from "react-hook-form";
import { FieldError } from "@/components/ui/field";
import { parseMsg } from "@/lib/validation";

/** Inline, translated validation message under a form field. */
export function FormFieldError({ error, id }: { error?: RhfFieldError; id?: string }) {
  const t = useTranslations("validation");
  const parsed = parseMsg(error?.message);
  if (!error) return null;
  const text = parsed ? t(parsed.k, parsed.v as never) : error.message;
  return <FieldError id={id}>{text}</FieldError>;
}
