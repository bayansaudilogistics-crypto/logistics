export type Severity = "red" | "amber" | "closed" | "ok";

export interface Alert { kind: string; text: string; severity: "red" | "amber"; priority: number }

export interface Container {
  id: number; position: number; container_no: string;
  pullout_from_port_date: string | null; last_return_date: string | null;
  empty_cntr_status: string | null; empty_return_date: string | null;
  delivery_location: string | null; seal_no: string | null; gross_wt_kg: number | null; pod_url: string | null;
}

export interface SeaShipment {
  id: number; jop: string | null; consignee_id: number | null; consignee_name_en: string | null; consignee_name_ar: string | null;
  imp_no: string | null; sales_person: string | null; bl_no: string; bl_status: string | null; no_of_units: string | null;
  shipping_line: string | null; port: string | null; pre_alert_status: string | null; eta: string | null;
  manifested: string | null; manifest_date: string | null; docs_with_broker: string | null; commodity: string | null;
  consignee_contact: string | null; closed_per_old_tracker: string | null; bayan_no: string | null; trml: string | null;
  bayan_issued_date: string | null; shipping_line_status: string | null; do_collected_date: string | null;
  detention_extension: string | null; mawani: string | null; fasah_status: string | null; fasah_status_display: string | null;
  terminal_invoice: string | null; duty_fees_paid_date: string | null;
  status: string; is_closed: boolean; row_severity: Severity; alerts: Alert[]; alert_text: string;
  containers: Container[]; first_container_label: string; is_lcl: boolean; archived: boolean;
}

export interface AirShipment {
  id: number; jop: string | null; consignee_id: number | null; consignee_name_en: string | null; imp_no: string | null;
  sales_person: string | null; mawb_hawb_no: string; pieces: number | null; gross_wt_kg: number | null; airport: string | null;
  pre_alert_status: string | null; gha: string | null; eta: string | null; bayan_no: string | null; bayan_issued_date: string | null;
  do_status: string | null; duty_fees_paid_date: string | null; fasah_status: string | null; gha_payment: string | null;
  cargo_status: string | null; cargo_collected_date: string | null; delivered_to_client_date: string | null;
  remarks: string | null; delivery_location: string | null; pod_url: string | null;
  status: string; is_closed: boolean; row_severity: Severity; alerts: Alert[]; alert_text: string; archived: boolean;
}

export interface Consignee { id: number; name_en: string; name_ar: string | null; importer_no: string | null; sales_person: string | null }
export interface Lookups {
  lists: Record<string, string[]>; consignees: Consignee[];
  awb_prefixes: { prefix: string; airline: string; airline_code: string; gha: string }[];
  alert_settings: { key: string; value: number; description: string | null }[];
}

export interface Summary {
  bayan_overdue: number; demurrage_risk: number; not_ready: number; empty_return: number; detention: number;
  air_storage_risk: number; recently_manifested: number;
  sea: { bayan_overdue: number; demurrage_risk: number; not_ready: number; empty_return: number };
  air: { bayan_overdue: number; storage_risk: number };
}

export interface UpdateResult<T> { shipment: T; pod_generated: boolean; pod_url: string | null }
export interface BulkResult { shipment: SeaShipment; filled_tba: string[]; added: string[]; rejected: { value: string; reason: string }[] }

export interface KpiCard { key: string; title: string; subtitle: string; count: number; items: { identifier: string; mode: string; red?: boolean }[] }
export interface ActionRow { id: number; identifier: string; mode: "Sea" | "Air"; consignee: string; sales_person: string; issue: string; more: number; severity: "red" | "amber"; priority: number; kinds: string[] }
export interface StageItem { id: number; identifier: string; consignee: string; days: number | null; stage: number; stage_name: string; pending: string }
export interface DocsPending { id: number; identifier: string; mode: "Sea" | "Air"; consignee: string; days: number | null; eta: string | null; status: string }
export interface ActionBoardData {
  today: string; headline: string; kpis: KpiCard[];
  health: { ok: boolean; total: number; message: string };
  actions: ActionRow[]; stages: { stage: number; name: string; meaning: string; count: number }[]; stage_items: StageItem[];
  prealert: { status: string; sea: number; air: number; total: number; meaning: string }[]; docs_pending: DocsPending[];
}
export interface DashboardData {
  as_of: string; sea: Record<string, number>; air: Record<string, number>;
  by_consignee: { consignee: string; active_bls: number; under_clearance: number; pulled_out_partial: number }[];
  by_shipping_line: { shipping_line: string; active_bls: number; containers: number }[];
  sales: { sales_person: string; total: number; sea: number; air: number; share: number; share_bar: string; in_progress: number; completed: number; pct_completed: number }[];
  sales_note: string;
}

export interface PermissionGroup {
  key: string;
  module: string;
  title: string;
  permissions: string[];
}

export interface Role {
  id: number;
  name: string;
  description: string | null;
  permissions: Record<string, string[]>;
  is_system: boolean;
}

export interface AppUser {
  id: number;
  full_name: string;
  email: string;
  role_id: number | null;
  role_name: string | null;
  active: boolean;
  username: string | null;
  is_developer: boolean;
}
