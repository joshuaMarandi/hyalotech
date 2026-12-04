import { NextResponse, type NextRequest } from "next/server";
import { getTranslations } from "next-intl/server";
import { apiError, requireApiPermission } from "@/lib/api/context";
import { readSheet } from "@/lib/api/spreadsheet";
import { importDefs, MAX_IMPORT_ROWS, type ImportDataset, type ImportIssue, type ImportResult } from "@/lib/import";

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * POST /api/v1/import/:dataset (multipart: file, mode=validate|commit)
 * validate: parse and check every row, insert nothing.
 * commit:   same checks; inserts only if every row is valid, in one statement
 *           under the caller's RLS (all or nothing).
 */
export async function POST(request: NextRequest, { params }: RouteContext<"/api/v1/import/[dataset]">) {
  const { dataset } = await params;
  if (!(dataset in importDefs)) return apiError(404, "not_found", "Unknown dataset");
  const def = importDefs[dataset as ImportDataset];

  const guard = await requireApiPermission(request, def.module, "create");
  if (!guard.ok) return guard.response;
  const db = guard.ctx.supabase;
  const t = await getTranslations("import");

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const mode = form?.get("mode") === "commit" ? "commit" : "validate";
  if (!(file instanceof File)) return apiError(422, "validation", t("errors.noFile"));
  if (file.size > MAX_BYTES) return apiError(422, "validation", t("errors.fileTooLarge"));
  if (!/\.(xlsx|csv)$/i.test(file.name)) return apiError(422, "validation", t("errors.fileType"));

  let records: Record<string, string>[];
  try {
    records = await readSheet(file);
  } catch {
    return apiError(422, "validation", t("errors.unreadable"));
  }
  if (records.length === 0) return apiError(422, "validation", t("errors.empty"));
  if (records.length > MAX_IMPORT_ROWS) return apiError(422, "validation", t("errors.tooManyRows", { max: MAX_IMPORT_ROWS }));

  const missing = def.columns.filter((c) => c.required && !(c.key in records[0]));
  if (missing.length) {
    return apiError(422, "validation", t("errors.missingColumns", { columns: missing.map((c) => c.key).join(", ") }));
  }

  // Lookups are generic per dataset; each definition pairs load() with validate().
  const lookups = await def.load(db, records);
  const issues: ImportIssue[] = [];
  const values: { row: number; value: never }[] = [];
  records.forEach((rec, i) => {
    const row = i + 2; // header is row 1
    const res = def.validate(rec, row, lookups as never);
    issues.push(...res.issues);
    if (res.value) values.push({ row, value: res.value as never });
  });
  if (def.crossCheck) issues.push(...(await def.crossCheck(values, lookups as never, db)));

  const badRows = new Set(issues.map((i) => i.row));
  const result: ImportResult = {
    mode,
    total: records.length,
    valid: records.length - badRows.size,
    issues: issues
      .sort((a, b) => a.row - b.row)
      .slice(0, 500)
      .map((i) => ({ row: i.row, column: i.column, message: t(`errors.${i.key}` as never, i.params as never) })),
  };

  if (mode === "commit") {
    if (issues.length) return NextResponse.json({ data: result }, { status: 422 });
    const { created, error } = await def.insert(db, values.map((v) => v.value));
    if (error) return apiError(422, "validation", error);
    result.created = created;
  }
  return NextResponse.json({ data: result });
}
