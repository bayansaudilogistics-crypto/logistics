import { useEffect, useState } from "react";

const TZ = "Asia/Riyadh";

/** Gregorian date, Hijri (Umm al-Qura) date and Riyadh time - all via the browser's Intl (no server round-trip). */
export default function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t); }, []);
  const f = (locale: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: TZ, ...o }).format(now);
  return (
    <div className="card w-full max-w-xs bg-navy-900 p-3 text-center font-[Lora] text-white">
      <div className="font-[Oswald] text-xs font-bold tracking-widest text-sky-300">{f("en-GB", { weekday: "long" }).toUpperCase()}</div>
      <div className="font-[Oswald] text-3xl font-black leading-none">{f("en-GB", { day: "2-digit" })}</div>
      <div className="font-[Lora] text-sm">{f("en-GB", { month: "long", year: "numeric" })}</div>
      <div className="my-2 border-t border-white/20" />
      <div className="font-[Oswald] text-[10px] tracking-widest text-sky-300">—— HIJRI · UMM AL-QURA ——</div>
      <div className="font-[Lora] text-sm font-semibold">{f("en-u-ca-islamic-umalqura", { day: "2-digit", month: "long", year: "numeric" })}</div>
      <div className="my-2 border-t border-white/20" />
      <div className="flex items-center justify-center gap-2 text-lg font-bold">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
        <span className="font-[Oswald]">{f("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}</span>
        <span className="font-[Lora] text-xs font-normal text-sky-300">· Riyadh</span>
      </div>
    </div>
  );
}
