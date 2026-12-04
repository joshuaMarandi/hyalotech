import { farmersImport } from "./farmers";
import { farmsImport } from "./farms";

export const importDefs = { farmers: farmersImport, farms: farmsImport } as const;
export type ImportDataset = keyof typeof importDefs;
export { MAX_IMPORT_ROWS } from "./types";
export type { ImportIssue } from "./types";

/** Response of POST /api/v1/import/:dataset */
export type ImportResult = {
  mode: "validate" | "commit";
  total: number;
  valid: number;
  issues: { row: number; column?: string; message: string }[];
  created?: number;
};
