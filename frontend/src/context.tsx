import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import type { Lookups, Summary } from "./types";

interface Ctx {
  lookups: Lookups | null;
  summary: Summary | null;
  reloadLookups: () => void;
  bump: () => void;                         // call after any edit: refreshes the banner counts
  toast: (msg: string, kind?: "info" | "error" | "success") => void;
}
const AppCtx = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppCtx);

export function AppProvider({ children }: { children: ReactNode }) {
  const [lookups, setLookups] = useState<Lookups | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [toasts, setToasts] = useState<{ id: number; msg: string; kind: string }[]>([]);
  const nextId = useRef(1);

  const loadSummary = useCallback(() => { api.get<Summary>("/api/summary").then(setSummary).catch(() => {}); }, []);
  const reloadLookups = useCallback(() => { api.get<Lookups>("/api/lookups").then(setLookups); }, []);
  useEffect(() => { reloadLookups(); loadSummary(); const t = setInterval(loadSummary, 60_000); return () => clearInterval(t); }, [loadSummary, reloadLookups]);

  const toast = useCallback((msg: string, kind: "info" | "error" | "success" = "info") => {
    const id = nextId.current++;
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 7000 : 4000);
  }, []);

  const value = useMemo(() => ({ lookups, summary, reloadLookups, bump: loadSummary, toast }), [lookups, summary, reloadLookups, loadSummary, toast]);
  return (
    <AppCtx.Provider value={value}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} className={`rounded-md px-3 py-2 text-sm text-white shadow-lg ${t.kind === "error" ? "bg-red-600" : t.kind === "success" ? "bg-emerald-600" : "bg-slate-800"}`}>
            {t.msg}
          </div>
        ))}
      </div>
    </AppCtx.Provider>
  );
}
