import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api";
import { useApp } from "../context";
import { fmtDate, GREEN, SEVERITY_ID, SEVERITY_ROW, statusBadge, toOptions } from "../lib";
import type { BulkResult, Consignee, Container, SeaShipment, UpdateResult } from "../types";
import AlertBanner from "./AlertBanner";
import Select from "./Select";
import EditCell, { CellType } from "./EditCell";
import Modal, { Field } from "./Modal";

interface X { sh: SeaShipment; c: Container | null; isBL: boolean; folded: boolean }
interface Col { key: string; label: string; group: string; w: number; detail?: "info" | "waybill"; render: (x: X) => ReactNode }

const GROUP_STYLE: Record<string, string> = {
  "INTERNAL · SHIPMENT INFO": "bg-amber-100", "AUTO STATUS": "bg-slate-200", CUSTOMS: "bg-sky-100", "SHIPPING LINE": "bg-emerald-100",
  TERMINAL: "bg-rose-100", TRANSPORTATION: "bg-violet-100", "WAYBILL & NOTES": "bg-slate-100", ALERT: "bg-red-100",
};
const STICKY = ["jop", "consignee", "imp", "bl"];             // frozen columns
const LEFT: Record<string, number> = { jop: 0, consignee: 70, imp: 240, bl: 320 };

export default function SeaTracker() {
  const { lookups, reloadLookups, bump, toast } = useApp();
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<SeaShipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [showClosed, setShowClosed] = useState(false);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [showInfo, setShowInfo] = useState(true);
  const [showWaybill, setShowWaybill] = useState(true);
  const [sel, setSel] = useState<{ sid: number; cid: number | null } | null>(null);
  const [flashId, setFlashId] = useState<number | null>(null);
  const [addFor, setAddFor] = useState<SeaShipment | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [editFor, setEditFor] = useState<SeaShipment | null>(null);
  const triedClosed = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await api.get<SeaShipment[]>(`/api/sea?include_closed=${showClosed}`)); } finally { setLoading(false); }
  }, [showClosed]);
  useEffect(() => { load(); }, [load]);

  // ?focus=<BL No> (from the Action Board) or a duplicate-entry hit -> scroll to + highlight the row
  const focusRow = useCallback((id: number) => setFlashId(id), []);
  useEffect(() => {
    const f = params.get("focus");
    if (!f || loading) return;
    const hit = rows.find((r) => r.bl_no === f.toUpperCase());
    if (hit) { focusRow(hit.id); setParams({}, { replace: true }); }
    else if (!showClosed && !triedClosed.current) { triedClosed.current = true; setShowClosed(true); }
    else { toast(`BL ${f} not found in the open tracker (it may be archived).`, "error"); setParams({}, { replace: true }); }
  }, [params, rows, loading, showClosed, focusRow, setParams, toast]);
  useEffect(() => {
    if (flashId === null) return;
    document.getElementById(`sea-row-${flashId}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    const t = setTimeout(() => setFlashId(null), 2600);
    return () => clearTimeout(t);
  }, [flashId, rows]);

  const replace = (sh: SeaShipment) => setRows((p) => p.map((r) => (r.id === sh.id ? sh : r)));

  function onError(e: unknown) {
    if (e instanceof ApiError && e.status === 409 && e.detail?.code === "duplicate") {
      toast(e.detail.message, "error");
      if (rows.some((r) => r.id === e.detail.existing_id)) focusRow(e.detail.existing_id);
      else if (!e.detail.archived) { setShowClosed(true); setTimeout(() => focusRow(e.detail.existing_id), 600); }
    } else toast(e instanceof Error ? e.message : String(e), "error");
  }
  async function saveBL(sh: SeaShipment, patch: Record<string, unknown>) {
    try { replace((await api.patch<UpdateResult<SeaShipment>>(`/api/sea/${sh.id}`, patch)).shipment); bump(); } catch (e) { onError(e); }
  }
  async function saveCont(sh: SeaShipment, c: Container, patch: Record<string, unknown>) {
    try {
      const r = await api.patch<UpdateResult<SeaShipment>>(`/api/sea/containers/${c.id}`, patch);
      replace(r.shipment); bump();
      if (r.pod_generated) toast(`📄 Waybill / POD created for ${c.container_no}`, "success");
    } catch (e) { onError(e); }
  }

  const L = (n: string) => toOptions(lookups?.lists[n]);
  const consOpts = (lookups?.consignees ?? []).map((c) => ({ value: String(c.id), label: c.name_en }));
  const createListValue = async (listName: string, label: string): Promise<string | null> => {
    try {
      await api.post(`/api/lists/${listName}`, { value: label });
      reloadLookups();
      toast(`"${label}" added to dropdown`, "success");
      return label;
    } catch (e) { onError(e); return null; }
  };
  const createConsignee = async (name: string): Promise<string | null> => {
    try {
      const created = await api.post<Consignee>("/api/consignees", { name_en: name });
      lookups && lookups.consignees.push(created);
      bump();
      toast(`Consignee "${name}" added`, "success");
      return String(created.id);
    } catch (e) { onError(e); return null; }
  };

  // ── cell factories ─────────────────────────────────────────────
  const bl = (field: keyof SeaShipment, type: CellType = "text", list?: string, o: { cls?: (s: SeaShipment) => string } = {}) =>
    (x: X): ReactNode => !x.isBL ? null : (
      <EditCell type={type} options={list ? L(list) : undefined} value={x.sh[field] as string | null}
        className={`${GREEN.has(String(x.sh[field])) ? "font-bold text-emerald-700" : ""} ${o.cls?.(x.sh) ?? ""}`}
        allowCustom={!!list} onCreate={list ? (label) => createListValue(list, label) : undefined}
        customLabel={list ? "Add new option..." : undefined}
        onSave={(v) => saveBL(x.sh, { [field]: v })} />
    );
  const summary: Record<string, (s: SeaShipment) => string> = {
    pullout_from_port_date: (s) => `${s.containers.filter((c) => c.pullout_from_port_date).length}/${s.containers.length} out`,
    last_return_date: (s) => fmtDate(s.containers.map((c) => c.last_return_date).filter(Boolean).sort()[0] as string),
    empty_cntr_status: (s) => `${s.containers.filter((c) => c.empty_cntr_status === "Returned").length}/${s.containers.length} returned`,
    empty_return_date: (s) => `${s.containers.filter((c) => c.empty_return_date).length}/${s.containers.length} back`,
  };
  const cn = (field: keyof Container, type: CellType = "text", list?: string) => (x: X): ReactNode => {
    if (!x.c) return null;
    if (x.folded) return <span className="block px-2 py-1 italic text-slate-500">{summary[field]?.(x.sh) ?? "…"}</span>;
    const c = x.c;
    const v = c[field] as string | number | null;
    return (
      <EditCell type={type} options={list ? L(list) : undefined} value={v}
        className={(field === "pullout_from_port_date" && v) || GREEN.has(String(v)) ? "font-bold text-emerald-700" : ""}
        allowCustom={!!list} onCreate={list ? (label) => createListValue(list, label) : undefined}
        customLabel={list ? "Add new option..." : undefined}
        onSave={(val) => saveCont(x.sh, c, { [field]: type === "number" && val !== null ? Number(val) : val })} />
    );
  };

  const COLS: Col[] = [
    { key: "jop", label: "JOP", group: "INTERNAL · SHIPMENT INFO", w: 70, render: bl("jop") },
    { key: "consignee", label: "Consignee", group: "INTERNAL · SHIPMENT INFO", w: 170, render: (x) => !x.isBL ? null : (
      <EditCell type="select" options={consOpts} value={x.sh.consignee_id} display={x.sh.consignee_name_en}
        title={x.sh.consignee_name_ar ?? undefined} allowCustom onCreate={createConsignee}
        customLabel="Add new consignee..." customPlaceholder="Enter new consignee..."
        onSave={(v) => saveBL(x.sh, { consignee_id: v ? Number(v) : null })} />) },
    { key: "imp", label: "IMP No.", group: "INTERNAL · SHIPMENT INFO", w: 80, render: (x) => x.isBL ? <EditCell readOnly value={x.sh.imp_no} title={`Sales: ${x.sh.sales_person ?? "—"}`} className="text-slate-500" onSave={() => {}} /> : null },
    { key: "bl", label: "BL No", group: "INTERNAL · SHIPMENT INFO", w: 120, render: (x) => !x.isBL ? null : (
      <button type="button" title={x.sh.alert_text || `Edit BL ${x.sh.bl_no}`}
        onClick={(e) => { e.stopPropagation(); setSel({ sid: x.sh.id, cid: x.c?.id ?? null }); setEditFor(x.sh); }}
        className={`w-full px-2 py-1 text-left font-mono ${SEVERITY_ID[x.sh.row_severity]} underline-offset-2 hover:underline`}>
        {x.sh.bl_no}
      </button>) },
    { key: "cntr", label: "Container Number", group: "INTERNAL · SHIPMENT INFO", w: 150, render: (x) => {
      if (!x.c) return null;
      const multi = x.sh.containers.length > 1;
      const toggle = x.isBL && multi ? (
        <button className="mr-1 rounded border border-slate-300 bg-white px-1 text-[11px] font-bold" title={x.folded ? "Show containers" : "Fold containers"}
          onClick={(e) => { e.stopPropagation(); setExpanded((p) => { const n = new Set(p); n.has(x.sh.id) ? n.delete(x.sh.id) : n.add(x.sh.id); return n; }); }}>{x.folded ? "+" : "−"}</button>) : null;
      const c = x.c;
      return (
        <div className="flex items-center px-1">
          {toggle}
          {x.folded
            ? <span className="truncate font-mono" title={x.sh.containers.map((k) => k.container_no).join("\n")}>{x.sh.first_container_label}</span>
            : <EditCell value={c.container_no} className="font-mono" onSave={(v) => v ? saveCont(x.sh, c, { container_no: v }) : undefined} />}
          {!x.folded && c.pod_url && <a className="ml-1" title="Open Waybill / POD" href={c.pod_url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>📄</a>}
        </div>);
    } },
    { key: "blst", label: "BL Status", group: "INTERNAL · SHIPMENT INFO", w: 130, detail: "info", render: bl("bl_status", "select", "bl_status") },
    { key: "units", label: "No. of Units", group: "INTERNAL · SHIPMENT INFO", w: 80, detail: "info", render: bl("no_of_units") },
    { key: "line", label: "Shipping Line", group: "INTERNAL · SHIPMENT INFO", w: 110, detail: "info", render: bl("shipping_line", "select", "shipping_line") },
    { key: "port", label: "PORT", group: "INTERNAL · SHIPMENT INFO", w: 80, detail: "info", render: bl("port", "select", "port") },
    { key: "pre", label: "Pre-alert Status", group: "INTERNAL · SHIPMENT INFO", w: 170, detail: "info", render: bl("pre_alert_status", "select", "pre_alert_status") },
    { key: "eta", label: "ETA 📅", group: "INTERNAL · SHIPMENT INFO", w: 95, render: bl("eta", "date") },
    { key: "man", label: "Manifested?", group: "INTERNAL · SHIPMENT INFO", w: 115, render: (x) => !x.isBL ? null : (
      <EditCell type="select" options={toOptions(["Manifested", "Not Manifested"])} value={x.sh.manifested}
        className={x.sh.manifested === "Manifested" ? "font-bold text-emerald-700" : ""} onSave={(v) => saveBL(x.sh, { manifested: v })} />) },
    { key: "status", label: "STATUS (auto)", group: "AUTO STATUS", w: 135, render: (x) => x.isBL ? <div className="px-1 py-0.5"><span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${statusBadge(x.sh.status)}`}>{x.sh.status}</span></div> : null },
    { key: "bayan", label: "Bayan No.", group: "CUSTOMS", w: 95, render: bl("bayan_no") },
    { key: "trml", label: "TRML", group: "CUSTOMS", w: 70, render: bl("trml", "select", "trml") },
    { key: "bdate", label: "Bayan Issued 📅", group: "CUSTOMS", w: 100, render: bl("bayan_issued_date", "date") },
    { key: "lst", label: "Shipping Line Status", group: "SHIPPING LINE", w: 160, render: bl("shipping_line_status", "select", "shipping_line_status") },
    { key: "do", label: "DO Collected 📅", group: "SHIPPING LINE", w: 100, render: bl("do_collected_date", "date") },
    { key: "det", label: "Detention / Extension", group: "SHIPPING LINE", w: 140, render: bl("detention_extension", "select", "detention_extension") },
    { key: "maw", label: "Mawani", group: "TERMINAL", w: 100, render: bl("mawani", "select", "mawani") },
    { key: "fasah", label: "FASAH STATUS", group: "TERMINAL", w: 130, render: (x) => !x.isBL ? null : (
      <EditCell type="select" options={L("fasah_status")} value={x.sh.fasah_status} display={x.sh.fasah_status_display}
        title={x.sh.fasah_status_display !== x.sh.fasah_status ? `D/O not collected - stored status: ${x.sh.fasah_status ?? "—"}` : undefined}
        className={`${x.sh.fasah_status_display !== x.sh.fasah_status ? "italic text-slate-500" : GREEN.has(x.sh.fasah_status ?? "") ? "font-bold text-emerald-700" : ""}`}
        onSave={(v) => saveBL(x.sh, { fasah_status: v })} />) },
    { key: "inv", label: "Terminal invoice", group: "TERMINAL", w: 100, render: bl("terminal_invoice", "select", "mawani") },
    { key: "duty", label: "Duty & Fees Paid 📅", group: "TERMINAL", w: 105, render: bl("duty_fees_paid_date", "date") },
    { key: "pull", label: "Pullout from Port 📅", group: "TRANSPORTATION", w: 105, render: cn("pullout_from_port_date", "date") },
    { key: "last", label: "Last Return 📅", group: "TRANSPORTATION", w: 100, render: cn("last_return_date", "date") },
    { key: "est", label: "Empty Cntr Status", group: "TRANSPORTATION", w: 115, render: cn("empty_cntr_status", "select", "empty_cntr_status") },
    { key: "ret", label: "Empty Return 📅", group: "TRANSPORTATION", w: 100, render: cn("empty_return_date", "date") },
    { key: "loc", label: "Delivery Location", group: "TRANSPORTATION", w: 110, render: cn("delivery_location", "select", "delivery_location") },
    { key: "seal", label: "Seal No.", group: "WAYBILL & NOTES", w: 90, detail: "waybill", render: cn("seal_no") },
    { key: "wt", label: "Gross Wt (kg)", group: "WAYBILL & NOTES", w: 90, detail: "waybill", render: cn("gross_wt_kg", "number") },
    { key: "com", label: "Commodity", group: "WAYBILL & NOTES", w: 130, detail: "waybill", render: bl("commodity") },
    { key: "ctc", label: "Consignee Contact", group: "WAYBILL & NOTES", w: 170, detail: "waybill", render: bl("consignee_contact") },
    { key: "md", label: "Manifest Date", group: "WAYBILL & NOTES", w: 100, detail: "waybill", render: bl("manifest_date", "date") },
    { key: "dwb", label: "Docs with broker", group: "WAYBILL & NOTES", w: 100, detail: "waybill", render: (x) => !x.isBL ? null : (
      <EditCell type="select" options={toOptions(["Yes", "No"])} value={x.sh.docs_with_broker} onSave={(v) => saveBL(x.sh, { docs_with_broker: v })} />) },
    { key: "old", label: "Closed per old tracker", group: "WAYBILL & NOTES", w: 130, detail: "waybill", render: bl("closed_per_old_tracker", "select", "closed_per_old_tracker") },
    { key: "alert", label: "Alert (auto)", group: "ALERT", w: 340, render: (x) => x.isBL ? <div className="px-2 py-1 text-xs text-slate-700" title={x.sh.alert_text}>{x.sh.alerts.map((a) => (
      <span key={a.kind} className={`mr-1 inline-block rounded px-1.5 py-0.5 ${a.severity === "red" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>{a.text}</span>))}</div> : null },
  ];
  const cols = COLS.filter((c) => !c.detail || (c.detail === "info" ? showInfo : showWaybill));

  // group header spans
  const groups: { name: string; span: number }[] = [];
  cols.forEach((c) => { const g = groups[groups.length - 1]; g && g.name === c.group ? g.span++ : groups.push({ name: c.group, span: 1 }); });
  if (!showWaybill) groups.splice(groups.findIndex((g) => g.name === "ALERT"), 0, { name: "WAYBILL & NOTES", span: 0 });

  const selectedBL = rows.find((r) => r.id === sel?.sid) ?? null;
  const total = useMemo(() => rows.length, [rows]);

  async function arrange() { await api.post("/api/sea/arrange"); await load(); toast("Sorted by ETA – open jobs on top, closed at the bottom", "success"); }
  async function toggleClosedJobs() {
    const next = !showClosed;
    setShowClosed(next);
    if (next) {
      try {
        const all = await api.get<SeaShipment[]>("/api/sea?include_closed=true");
        const closedCount = all.filter((row) => row.is_closed).length;
        toast(closedCount ? `${closedCount} closed BL(s) shown` : "No closed BL jobs found", closedCount ? "success" : "info");
      } catch (e) { onError(e); }
    }
  }
  async function checkManifests() {
    toast("Checking FASAH manifests…");
    try {
      const r = await api.post<{ checked: number; updated: string[]; errors: unknown[] }>("/api/sea/check-manifests");
      toast(`FASAH: ${r.checked} BL(s) checked, ${r.updated.length} newly manifested${r.updated.length ? " – " + r.updated.join(", ") : ""}${r.errors.length ? `, ${r.errors.length} error(s)` : ""}`, r.errors.length ? "error" : "success");
      await load(); bump();
    } catch (e) { onError(e); }
  }
  async function makePod() {
    if (!sel?.cid) return toast("Select a container row first (click a row).", "error");
    try {
      const r = await api.post<UpdateResult<SeaShipment>>(`/api/sea/containers/${sel.cid}/pod`);
      replace(r.shipment);
      if (r.pod_url) window.open(r.pod_url, "_blank");
    } catch (e) { onError(e); }
  }

  const renderRow = (sh: SeaShipment, c: Container | null, isBL: boolean) => {
    const folded = sh.containers.length > 1 && !expanded.has(sh.id);
    const isSel = sel?.sid === sh.id && (isBL ? folded || sel.cid === c?.id : sel.cid === c?.id);
    const bg = isSel ? "bg-sky-100" : SEVERITY_ROW[sh.row_severity];
    return (
      <tr key={`${sh.id}-${c?.id ?? "x"}-${isBL}`} id={isBL ? `sea-row-${sh.id}` : undefined}
        className={flashId === sh.id && isBL ? "flash" : ""} onClick={() => setSel({ sid: sh.id, cid: c?.id ?? null })}>
        {cols.map((col) => (
          <td key={col.key} className={`td ${bg}`} style={{ minWidth: col.w, width: col.w, ...(STICKY.includes(col.key) ? { position: "sticky", left: LEFT[col.key], zIndex: 5 } : {}) }}>
            {col.render({ sh, c, isBL, folded })}
          </td>
        ))}
        {!showWaybill && <td className={`td ${bg}`} />}
      </tr>
    );
  };

  return (
    <div>
      <AlertBanner mode="sea" />
      <div className="px-4 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-2 text-lg font-extrabold text-navy-800">Sea Import Tracker</h1>
          <button className="btn btn-primary" onClick={() => setNewOpen(true)}>＋ New BL</button>
          <button className="btn" disabled={!selectedBL} onClick={() => selectedBL && setAddFor(selectedBL)}>＋ Add Containers to Selected BL</button>
          <button type="button" aria-pressed={showClosed} className="btn" onClick={toggleClosedJobs}>{showClosed ? "Hide Closed Jobs" : "Show Closed Jobs"}</button>
          <button className="btn" onClick={arrange}>Arrange by ETA Now</button>
          <button className="btn" disabled={!sel?.cid} onClick={makePod}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6z" />
            </svg>
            Make POD
          </button>
        </div>
        <div className="mt-2 flex items-center justify-between">
          <button className="btn" onClick={checkManifests}>Check Manifests on FASAH</button>
          <span className="text-xs text-slate-500">{total} BL(s){selectedBL ? ` · selected: ${selectedBL.bl_no}` : ""}</span>
        </div>
      </div>
      <div className="grid-wrap overflow-auto mx-4 rounded border border-slate-300 bg-white">
        <table className="border-collapse">
          <thead>
            <tr>
              {groups.map((g) => (
                <th key={g.name} colSpan={Math.max(g.span, 1)} style={{ position: "sticky", top: 0, zIndex: 10 }} className={`th ${GROUP_STYLE[g.name]}`}>
                  {g.name}
                  {g.name === "INTERNAL · SHIPMENT INFO" && <button className="ml-2 rounded border border-slate-400 bg-white px-1" onClick={() => setShowInfo((v) => !v)}>{showInfo ? "−" : "+"}</button>}
                  {g.name === "WAYBILL & NOTES" && <button className="ml-1 rounded border border-slate-400 bg-white px-1" onClick={() => setShowWaybill((v) => !v)}>{showWaybill ? "−" : "+"}</button>}
                </th>
              ))}
            </tr>
            <tr>
              {cols.map((c) => (
                <th key={c.key} className="th bg-slate-50" style={{ position: "sticky", top: 27, zIndex: STICKY.includes(c.key) ? 20 : 10, minWidth: c.w, ...(STICKY.includes(c.key) ? { left: LEFT[c.key] } : {}) }}>{c.label}</th>
              ))}
              {!showWaybill && <th className="th bg-slate-50" style={{ position: "sticky", top: 27, zIndex: 10, minWidth: 28 }} />}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !loading && <tr><td className="p-6 text-slate-400" colSpan={cols.length}>No open BLs. Use “＋ New BL”.</td></tr>}
            {rows.map((sh) => {
              const first = sh.containers[0] ?? null;
              const extra = expanded.has(sh.id) ? sh.containers.slice(1) : [];
              return [renderRow(sh, first, true), ...extra.map((c) => renderRow(sh, c, false))];
            })}
          </tbody>
        </table>
      </div>
      {addFor && <AddContainers sh={addFor} onClose={() => setAddFor(null)} onDone={(s) => { replace(s); setExpanded((p) => { const n = new Set(p); n.delete(s.id); return n; }); bump(); }} />}
      {newOpen && <NewBL onClose={() => setNewOpen(false)} onCreated={async (s) => { setNewOpen(false); await load(); focusRow(s.id); bump(); }} onError={onError} />}
      {editFor && <EditBL sh={editFor} onClose={() => setEditFor(null)} onSave={async (patch) => { await saveBL(editFor, patch); setEditFor(null); }} />}
    </div>
  );
}

function AddContainers({ sh, onClose, onDone }: { sh: SeaShipment; onClose: () => void; onDone: (s: SeaShipment) => void }) {
  const [text, setText] = useState("");
  const [res, setRes] = useState<BulkResult | null>(null);
  const { toast } = useApp();
  async function submit() {
    try {
      const r = await api.post<BulkResult>(`/api/sea/${sh.id}/containers/bulk`, { text });
      setRes(r); onDone(r.shipment);
      if (!r.rejected.length) { toast(`${r.filled_tba.length} TBA slot(s) filled, ${r.added.length} container(s) added`, "success"); onClose(); }
    } catch (e) { toast(e instanceof Error ? e.message : String(e), "error"); }
  }
  return (
    <Modal title={`Add containers to ${sh.bl_no}`} onClose={onClose}>
      <p className="mb-2 text-xs text-slate-500">Paste container numbers – one per line or comma separated. TBA slots are filled first, then new rows are added. Wrong formats and duplicates are blocked.</p>
      <textarea className="h-36 w-full rounded border border-slate-300 p-2 font-mono text-sm" placeholder={"MSCU1234567, TCLU7654321\nMSKU1112223"} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
      {res && (
        <div className="mt-2 space-y-1 text-sm">
          {res.filled_tba.length > 0 && <div className="text-emerald-700">Filled TBA: {res.filled_tba.join(", ")}</div>}
          {res.added.length > 0 && <div className="text-emerald-700">Added: {res.added.join(", ")}</div>}
          {res.rejected.map((r) => <div key={r.value} className="text-red-700">✗ {r.value} – {r.reason}</div>)}
        </div>
      )}
      <div className="mt-3 flex justify-end gap-2"><button className="btn" onClick={onClose}>{res ? "Close" : "Cancel"}</button><button className="btn btn-primary" disabled={!text.trim()} onClick={submit}>Add</button></div>
    </Modal>
  );
}

function EditBL({ sh, onClose, onSave }: { sh: SeaShipment; onClose: () => void; onSave: (patch: Record<string, unknown>) => Promise<void> }) {
  const { lookups } = useApp();
  const [f, setF] = useState<Record<string, string>>({
    bl_no: sh.bl_no,
    consignee_id: sh.consignee_id ? String(sh.consignee_id) : "",
    bl_status: sh.bl_status ?? "",
    no_of_units: sh.no_of_units ?? "",
    shipping_line: sh.shipping_line ?? "",
    port: sh.port ?? "",
    pre_alert_status: sh.pre_alert_status ?? "",
    eta: sh.eta ?? "",
    manifested: sh.manifested ?? "",
    manifest_date: sh.manifest_date ?? "",
    commodity: sh.commodity ?? "",
    consignee_contact: sh.consignee_contact ?? "",
    bayan_no: sh.bayan_no ?? "",
    trml: sh.trml ?? "",
    bayan_issued_date: sh.bayan_issued_date ?? "",
    shipping_line_status: sh.shipping_line_status ?? "",
    do_collected_date: sh.do_collected_date ?? "",
    detention_extension: sh.detention_extension ?? "",
    mawani: sh.mawani ?? "",
    fasah_status: sh.fasah_status ?? "",
    terminal_invoice: sh.terminal_invoice ?? "",
    duty_fees_paid_date: sh.duty_fees_paid_date ?? "",
  });
  const set = (k: string) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const sel = (k: string, options: string[]) => (
    <Select value={f[k] ?? ""} onChange={(v) => setF((p) => ({ ...p, [k]: v }))} options={options.map((v) => ({ value: v, label: v }))} />
  );

  async function submit() {
    const patch: Record<string, unknown> = {};
    Object.entries(f).forEach(([k, v]) => { patch[k] = k === "consignee_id" ? (v ? Number(v) : null) : (v || null); });
    await onSave(patch);
  }

  return (
    <Modal title={`Edit BL - ${sh.bl_no}`} onClose={onClose} wide>
      <div className="grid max-h-[70vh] grid-cols-2 gap-3 overflow-y-auto pr-1">
        <Field label="JOP"><input value={sh.jop ?? ""} readOnly className="bg-slate-100" /></Field>
        <Field label="IMP No."><input value={sh.imp_no ?? ""} readOnly className="bg-slate-100" /></Field>
        <Field label="BL No *"><input value={f.bl_no ?? ""} onChange={set("bl_no")} /></Field>
        <Field label="Consignee"><Select value={f.consignee_id ?? ""} onChange={(v) => setF((p) => ({ ...p, consignee_id: v }))}
          options={(lookups?.consignees ?? []).map((c) => ({ value: String(c.id), label: c.name_en }))} /></Field>
        <Field label="BL Status">{sel("bl_status", lookups?.lists.bl_status ?? [])}</Field>
        <Field label="No. of Units"><input value={f.no_of_units ?? ""} onChange={set("no_of_units")} /></Field>
        <Field label="Shipping Line">{sel("shipping_line", lookups?.lists.shipping_line ?? [])}</Field>
        <Field label="Port">{sel("port", lookups?.lists.port ?? [])}</Field>
        <Field label="Pre-alert Status">{sel("pre_alert_status", lookups?.lists.pre_alert_status ?? [])}</Field>
        <Field label="ETA"><input type="date" value={f.eta ?? ""} onChange={set("eta")} /></Field>
        <Field label="Manifested">{sel("manifested", ["Manifested", "Not Manifested"])}</Field>
        <Field label="Manifest Date"><input type="date" value={f.manifest_date ?? ""} onChange={set("manifest_date")} /></Field>
        <Field label="Commodity"><input value={f.commodity ?? ""} onChange={set("commodity")} /></Field>
        <Field label="Consignee Contact"><input value={f.consignee_contact ?? ""} onChange={set("consignee_contact")} /></Field>
        <Field label="Bayan No"><input value={f.bayan_no ?? ""} onChange={set("bayan_no")} /></Field>
        <Field label="TRML">{sel("trml", lookups?.lists.trml ?? [])}</Field>
        <Field label="Bayan Issued"><input type="date" value={f.bayan_issued_date ?? ""} onChange={set("bayan_issued_date")} /></Field>
        <Field label="Shipping Line Status">{sel("shipping_line_status", lookups?.lists.shipping_line_status ?? [])}</Field>
        <Field label="DO Collected"><input type="date" value={f.do_collected_date ?? ""} onChange={set("do_collected_date")} /></Field>
        <Field label="Detention / Extension">{sel("detention_extension", lookups?.lists.detention_extension ?? [])}</Field>
        <Field label="Mawani">{sel("mawani", lookups?.lists.mawani ?? [])}</Field>
        <Field label="FASAH Status">{sel("fasah_status", lookups?.lists.fasah_status ?? [])}</Field>
        <Field label="Terminal Invoice">{sel("terminal_invoice", lookups?.lists.mawani ?? [])}</Field>
        <Field label="Duty & Fees Paid"><input type="date" value={f.duty_fees_paid_date ?? ""} onChange={set("duty_fees_paid_date")} /></Field>
        <Field label="Containers"><input value={sh.containers.map((c) => c.container_no).join(", ")} readOnly className="bg-slate-100" /></Field>
      </div>
      <div className="mt-4 flex justify-end gap-2"><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!f.bl_no?.trim()} onClick={submit}>Save</button></div>
    </Modal>
  );
}

function NewBL({ onClose, onCreated, onError }: { onClose: () => void; onCreated: (s: SeaShipment) => void; onError: (e: unknown) => void }) {
  const { lookups, reloadLookups, toast } = useApp();
  const [f, setF] = useState<Record<string, string>>({ container_no: "TBA" });
  const set = (k: string) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  useEffect(() => {
    api.get<{ jop: string }>("/api/sea/next-jop")
      .then((r) => setF((p) => ({ ...p, jop: r.jop })))
      .catch(() => {});
  }, []);
  const createConsignee = async (name: string): Promise<string | null> => {
    try {
      const created = await api.post<Consignee>("/api/consignees", { name_en: name });
      reloadLookups();
      toast(`Consignee "${name}" added`, "success");
      return String(created.id);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
      return null;
    }
  };
  const createListValue = async (listName: string, label: string): Promise<string | null> => {
    try {
      await api.post(`/api/lists/${listName}`, { value: label });
      reloadLookups();
      toast(`"${label}" added to dropdown`, "success");
      return label;
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
      return null;
    }
  };
  async function submit() {
    const body: Record<string, unknown> = { ...f };
    if (f.consignee_id) body.consignee_id = Number(f.consignee_id);
    try { onCreated(await api.post<SeaShipment>("/api/sea", body)); } catch (e) { onError(e); onClose(); }
  }
  return (
    <Modal title="New BL" onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="JOP (auto)"><input value={f.jop ?? "Loading..."} readOnly className="bg-slate-100" /></Field>
        <Field label="BL No *"><input value={f.bl_no ?? ""} onChange={set("bl_no")} autoFocus /></Field>
        <Field label="Consignee"><Select value={String(f.consignee_id ?? "")} onChange={(v) => set("consignee_id")({ target: { value: v } })}
          options={(lookups?.consignees ?? []).map((c) => ({ value: String(c.id), label: c.name_en }))} allowCustom onCreate={createConsignee}
          customLabel="Add new consignee..." customPlaceholder="Enter new consignee..." /></Field>
        <Field label="First container (or TBA / LCL)"><input value={f.container_no} onChange={set("container_no")} /></Field>
        <Field label="No. of units"><input placeholder="2*40HC" value={f.no_of_units ?? ""} onChange={set("no_of_units")} /></Field>
        <Field label="ETA"><input type="date" value={f.eta ?? ""} onChange={set("eta")} /></Field>
        <Field label="Shipping line"><Select value={f.shipping_line ?? ""} onChange={(v) => set("shipping_line")({ target: { value: v } })} options={(lookups?.lists.shipping_line ?? []).map((v) => ({ value: v, label: v }))} allowCustom onCreate={(label) => createListValue("shipping_line", label)} /></Field>
        <Field label="Port"><Select value={f.port ?? ""} onChange={(v) => set("port")({ target: { value: v } })} options={(lookups?.lists.port ?? []).map((v) => ({ value: v, label: v }))} allowCustom onCreate={(label) => createListValue("port", label)} /></Field>
      </div>
      <div className="mt-4 flex justify-end gap-2"><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!f.bl_no?.trim()} onClick={submit}>Create</button></div>
    </Modal>
  );
}
