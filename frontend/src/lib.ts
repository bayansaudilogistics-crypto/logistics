const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-15" -> "15-Dec-26" */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return `${String(d).padStart(2, "0")}-${MON[m - 1]}-${String(y).slice(2)}`;
}

/** Milestone values that render green + bold ("completed step"). */
export const GREEN = new Set(["Manifested", "Paid", "Fully Released", "D/O Linked", "Returned", "Invoice Paid", "Released", "DO Ready", "Docs Complete"]);

export const SEVERITY_ROW: Record<string, string> = {
  red: "bg-red-50", amber: "bg-amber-50", closed: "bg-slate-100 text-slate-500", ok: "bg-white",
};
export const SEVERITY_ID: Record<string, string> = {
  red: "text-red-700 font-bold", amber: "text-amber-700 font-bold", closed: "text-slate-500", ok: "text-navy-800",
};

export function statusBadge(status: string): string {
  if (status === "Closed" || status === "Delivered") return "bg-slate-300 text-slate-700";
  if (/Pulled Out|Collected|Released|Paid/.test(status)) return "bg-emerald-100 text-emerald-800";
  if (/Arrived|Pending Update/.test(status)) return "bg-amber-100 text-amber-800";
  if (/Transit/.test(status)) return "bg-sky-100 text-sky-800";
  return "bg-indigo-100 text-indigo-800";
}

export const toOptions = (xs: string[] | undefined) => (xs ?? []).map((v) => ({ value: v, label: v }));
