import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { fmtDate } from "../lib";
import type { AirShipment, SeaShipment } from "../types";

/** Read-only archive ("Sea – Closed" / "Air – Closed"): jobs move here 7 days after empty return / delivery. */
export default function ClosedJobs({ mode }: { mode: "sea" | "air" }) {
  const [rows, setRows] = useState<(SeaShipment | AirShipment)[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => { setRows(null); api.get<(SeaShipment | AirShipment)[]>(`/api/${mode}?archived=true`).then(setRows); }, [mode]);

  const shown = useMemo(() => (rows ?? []).filter((r) => !q || JSON.stringify(r).toLowerCase().includes(q.toLowerCase())), [rows, q]);
  const sea = mode === "sea";
  const heads = sea
    ? ["JOP", "Consignee", "IMP No.", "BL No", "Container(s)", "BL Status", "Units", "Line", "Port", "ETA", "STATUS", "Bayan No.", "TRML", "Bayan Issued", "DO Collected", "Duty Paid", "Pullout", "Last Return", "Empty Return", "Delivery"]
    : ["JOP", "Consignee", "IMP No.", "AWB No.", "Pieces", "Gross Wt", "Airport", "GHA", "ETA", "STATUS", "Bayan No.", "Bayan Issued", "Duty Paid", "FASAH", "GHA Payment", "Collected", "Delivered", "Location", "Remarks"];

  const seaRow = (s: SeaShipment) => {
    const cs = s.containers;
    const dates = (k: "pullout_from_port_date" | "last_return_date" | "empty_return_date") => cs.map((c) => fmtDate(c[k])).filter(Boolean).join(", ");
    return [s.jop, s.consignee_name_en, s.imp_no, s.bl_no, cs.map((c) => c.container_no).join(", "), s.bl_status, s.no_of_units, s.shipping_line, s.port, fmtDate(s.eta), s.status, s.bayan_no, s.trml,
      fmtDate(s.bayan_issued_date), fmtDate(s.do_collected_date), fmtDate(s.duty_fees_paid_date), dates("pullout_from_port_date"), dates("last_return_date"), dates("empty_return_date"), cs[0]?.delivery_location];
  };
  const airRow = (a: AirShipment) => [a.jop, a.consignee_name_en, a.imp_no, a.mawb_hawb_no, a.pieces, a.gross_wt_kg, a.airport, a.gha, fmtDate(a.eta), a.status, a.bayan_no, fmtDate(a.bayan_issued_date),
    fmtDate(a.duty_fees_paid_date), a.fasah_status, a.gha_payment, fmtDate(a.cargo_collected_date), fmtDate(a.delivered_to_client_date), a.delivery_location, a.remarks];

  return (
    <div className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-extrabold text-navy-800">{sea ? "Sea" : "Air"} Import – CLOSED JOBS <span className="text-sm font-normal text-slate-500">(archive, filled automatically · read-only)</span></h1>
        <input className="ml-auto rounded border border-slate-300 px-2 py-1 text-sm" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="text-xs text-slate-500">{shown.length} job(s)</span>
      </div>
      <div className="overflow-auto rounded border border-slate-300 bg-slate-50">
        <table className="w-full border-collapse text-[13px]">
          <thead className="bg-slate-800 text-white"><tr>{heads.map((h) => <th key={h} className="whitespace-nowrap px-2 py-1.5 text-left text-[11px] font-semibold uppercase">{h}</th>)}</tr></thead>
          <tbody>
            {rows === null && <tr><td className="p-4 text-slate-400" colSpan={heads.length}>Loading…</td></tr>}
            {rows !== null && shown.length === 0 && <tr><td className="p-6 text-center text-slate-400" colSpan={heads.length}>No archived jobs yet. Closed jobs move here 7 days after the empty return{sea ? "" : " / delivery"} date.</td></tr>}
            {shown.map((r) => (
              <tr key={r.id} className="border-t border-slate-200 text-slate-600">
                {(sea ? seaRow(r as SeaShipment) : airRow(r as AirShipment)).map((v, i) => <td key={i} className="whitespace-nowrap px-2 py-1.5">{v ?? ""}</td>)}
              </tr>))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
