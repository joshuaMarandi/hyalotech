"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { applyListQuery, defaultListState, pageRange, type DatasetDef, type ListState } from "@/lib/list";

export type ListResult<Row> = { rows: Row[]; total: number };

/**
 * Dataset definitions are generic over table names, so the client is used
 * untyped here; each dataset declares its own Row type for the select.
 */
function untypedClient(): SupabaseClient {
  return createClient() as unknown as SupabaseClient;
}

export function useListState(def: DatasetDef<unknown>, initial?: Partial<ListState>) {
  const [state, setState] = useState<ListState>({ ...defaultListState(def.defaultSort), ...initial });
  const update = (patch: Partial<ListState>) =>
    setState((s) => ({ ...s, ...patch, page: "page" in patch ? (patch.page ?? 0) : 0 }));
  const setFilter = (key: string, value: string | undefined) =>
    setState((s) => ({ ...s, page: 0, filters: { ...s.filters, [key]: value || undefined } }));
  const reset = () => setState({ ...defaultListState(def.defaultSort), pageSize: state.pageSize });
  return { state, update, setFilter, reset };
}

export function useList<Row>(def: DatasetDef<Row>, state: ListState) {
  const q = useDeferredValue(state.q);
  const effective = useMemo(() => ({ ...state, q }), [state, q]);

  return useQuery<ListResult<Row>>({
    queryKey: ["list", def.table, def.select, effective],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const [from, to] = pageRange(effective);
      // "*" for the type parser only: the select string is dataset-defined at runtime.
      const base = untypedClient().from(def.table).select(def.select as "*", { count: "exact" });
      const { data, error, count } = await applyListQuery(base, def, effective).range(from, to);
      if (error) throw error;
      return { rows: (data ?? []) as Row[], total: count ?? 0 };
    },
  });
}
