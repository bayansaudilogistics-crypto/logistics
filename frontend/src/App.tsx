import { useState } from "react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import ActionBoard from "./components/ActionBoard";
import AirTracker from "./components/AirTracker";
import ClosedJobs from "./components/ClosedJobs";
import Dashboard from "./components/Dashboard";
import Lists from "./components/Lists";
import SeaTracker from "./components/SeaTracker";
import UserManagement from "./components/UserManagement";
import { useApp } from "./context";

// path, label, icon, accent (mirrors the workbook's tab colours)
const NAV: [string, string, "action" | "sea" | "air" | "dashboard" | "lists" | "archive" | "users", string][] = [
  ["/action-board", "Action Board", "action", "bg-red-500"],
  ["/sea", "Sea Tracker", "sea", "bg-sky-400"],
  ["/air", "Air Tracker", "air", "bg-slate-300"],
  ["/dashboard", "Dashboard", "dashboard", "bg-white"],
  ["/lists", "Lists", "lists", "bg-slate-400"],
  ["/sea-closed", "Sea – Closed", "archive", "bg-slate-500"],
  ["/air-closed", "Air – Closed", "archive", "bg-slate-600"],
  ["/users", "User Management", "users", "bg-slate-400"],
];

function Icon({ name, className = "h-5 w-5" }: { name: "anchor" | "action" | "sea" | "air" | "dashboard" | "lists" | "archive" | "users"; className?: string }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} {...common}>
      {name === "anchor" && <><circle cx="12" cy="5" r="2" /><path d="M12 7v12M5 11h14M5 11l-2 2m2-2 2 2M19 11l-2 2m2-2 2 2M8 19c1.2 1.3 2.5 2 4 2s2.8-.7 4-2" /></>}
      {name === "action" && <><path d="M12 3v3M12 18v3M4.2 7.5l2.6 1.5M17.2 15l2.6 1.5M4.2 16.5 6.8 15M17.2 9l2.6-1.5" /><circle cx="12" cy="12" r="5" /><path d="M12 9v3l2 1" /></>}
      {name === "sea" && <><path d="M3 16c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 4.5 0 3-1 4.5 0M5 14l2-6h10l2 6M12 8V5M9 5h6" /><path d="M8 11h8" /></>}
      {name === "air" && <><path d="M22 16l-8-3V5.5a2 2 0 0 0-4 0V13l-8 3v2l8-1.5V21l-2 1v1l4-.5 4 .5v-1l-2-1v-4.5l8 1.5z" /></>}
      {name === "dashboard" && <><rect x="3" y="3" width="7" height="18" rx="1" /><rect x="14" y="3" width="7" height="8" rx="1" /><rect x="14" y="15" width="7" height="6" rx="1" /></>}
      {name === "lists" && <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></>}
      {name === "archive" && <><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10h14V9M9 13h6" /></>}
      {name === "users" && <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>}
    </svg>
  );
}

export default function App({ onLogout }: { onLogout: () => void }) {
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);          // mobile drawer
  const { summary: s } = useApp();
  useLocation();
  const urgent = s ? s.bayan_overdue + s.demurrage_risk + s.not_ready + s.empty_return : 0;

  return (
    <div className="flex min-h-screen">
      {open && <div className="fixed inset-0 z-30 bg-slate-900/50 md:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[#162A42] text-white transition-all md:sticky md:top-0 md:h-screen md:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"} ${collapsed ? "md:w-16" : "md:w-56"} w-60 shrink-0`} style={{ backgroundColor: "#0B192C" }}>
        <div className="flex items-center gap-2 border-b border-[#162A42] px-4 py-4">
          <Icon name="anchor" className="h-6 w-6 shrink-0 text-[#38BDF8]" />
          {!collapsed && <div className="leading-tight"><div className="text-sm font-semibold uppercase tracking-wide text-white">PIVOT SHIPPING</div><div className="mt-0.5 text-[11px] font-medium text-[#7DD3FC]">Import Clearance</div></div>}
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
          {NAV.map(([to, label, icon, accent], i) => (
            <div key={to}>
              {i === 4 && <div className="my-2 border-t border-white/10" />}
              <NavLink to={to} onClick={() => setOpen(false)} aria-label={label}
                className={({ isActive }) => `group flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] font-medium tracking-[-0.01em] ${isActive ? "border border-[rgba(56,189,248,0.22)] text-[#E0F2FE]" : "text-[#CBD5E1] hover:bg-white/[0.04] hover:text-[#F1F5F9]"}`}
                style={({ isActive }) => isActive ? { background: "linear-gradient(90deg, rgba(14,116,144,0.34) 0%, rgba(15,76,117,0.22) 100%)", fontWeight: 600 } : undefined}>
                {({ isActive }) => (
                  <>
                    <Icon name={icon} className={`h-5 w-5 shrink-0 ${isActive ? "text-[#38BDF8]" : "text-[#94A3B8]"} transition-colors group-hover:text-[#F1F5F9]`} />
                    {!collapsed && <span className="flex-1 truncate">{label}</span>}
                    {!collapsed && to === "/action-board" && urgent > 0 && <span className="rounded-full bg-[#EF4444] px-2 text-[12px] font-bold text-white">{urgent}</span>}
                  </>
                )}
              </NavLink>
            </div>))}
        </nav>
        <div className="space-y-1 border-t border-[#162A42] p-2 text-xs">
          <a href="/docs" target="_blank" rel="noreferrer" className="block rounded px-3 py-1.5 text-[#64748B] hover:bg-white/[0.04] hover:text-[#CBD5E1]">{collapsed ? "↗" : "API docs ↗"}</a>
          <button onClick={onLogout} className="flex w-full items-center gap-2 rounded px-3 py-1.5 text-left text-[#CBD5E1] hover:bg-red-500/10 hover:text-red-300" aria-label="Logout">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 17l5-5-5-5M15 12H3M14 3h5a2 2 0 012 2v14a2 2 0 01-2 2h-5" />
            </svg>
            {!collapsed && <span>Logout</span>}
          </button>
          <button onClick={() => setCollapsed((v) => !v)} className="hidden w-full rounded px-3 py-1.5 text-left text-[#64748B] hover:bg-white/[0.04] hover:text-[#CBD5E1] md:block">{collapsed ? "»" : "« Collapse"}</button>
        </div>
      </aside>

      <div className="h-screen min-w-0 flex-1 overflow-y-auto bg-[#F8FAFC]">
        <div className="sticky top-0 z-20 flex items-center gap-3 bg-navy-800 px-4 py-2 text-white md:hidden">
          <button onClick={() => setOpen(true)} className="text-xl" aria-label="Open menu">☰</button><span className="text-sm font-black">PIVOT SHIPPING</span>
        </div>
        <main>
          <Routes>
            <Route path="/" element={<Navigate to="/action-board" replace />} />
            <Route path="/action-board" element={<ActionBoard />} />
            <Route path="/sea" element={<SeaTracker />} />
            <Route path="/air" element={<AirTracker />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/lists" element={<Lists />} />
            <Route path="/sea-closed" element={<ClosedJobs mode="sea" />} />
            <Route path="/air-closed" element={<ClosedJobs mode="air" />} />
            <Route path="/users" element={<UserManagement />} />
            <Route path="*" element={<Navigate to="/action-board" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
