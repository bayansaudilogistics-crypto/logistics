import { ReactNode } from "react";

export default function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-slate-900/50 p-3 pt-8 sm:p-4 sm:pt-12" onMouseDown={onClose}>
      <div className={`card w-full ${wide ? "max-w-[760px]" : "max-w-lg"} p-4`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-bold text-navy-800">{title}</h2>
          <button className="text-slate-400 hover:text-slate-700" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-xs font-semibold text-slate-600">
      {label}
      <div className="mt-0.5 font-normal [&>input]:w-full [&>select]:w-full [&>input]:rounded [&>select]:rounded [&>input]:border [&>select]:border [&>input]:border-slate-300 [&>select]:border-slate-300 [&>input]:px-2 [&>select]:px-2 [&>input]:py-1.5 [&>select]:py-1.5 [&>input]:text-sm [&>select]:text-sm">{children}</div>
    </label>
  );
}
