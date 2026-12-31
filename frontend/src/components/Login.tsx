import { useState } from "react";
import { api, ApiError } from "../api";

export default function Login({ onLogin }: { onLogin: (user: { full_name: string; username: string; role_name: string | null; is_developer: boolean }) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const user = await api.post<{ full_name: string; username: string; role_name: string | null; is_developer: boolean }>("/api/auth/login", { username, password });
      localStorage.setItem("tracker_user", JSON.stringify(user));
      onLogin(user);
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0B192C] px-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-xl border border-white/10 bg-white p-6 shadow-2xl">
        <div className="mb-6 text-center">
          <div className="text-lg font-black uppercase tracking-wide text-navy-800">PIVOT SHIPPING</div>
          <div className="mt-1 text-sm text-slate-500">Import Clearance Tracker</div>
        </div>
        <label className="mb-3 block text-xs font-bold uppercase text-slate-500">Username
          <input autoComplete="username" autoFocus className="mt-1 w-full rounded border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-sky-600"
            value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label className="mb-4 block text-xs font-bold uppercase text-slate-500">Password
          <div className="relative mt-1">
            <input type={showPassword ? "text" : "password"} autoComplete="current-password" className="w-full rounded border border-slate-300 px-3 py-2.5 pr-11 text-sm text-slate-800 outline-none focus:border-sky-600"
              value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" onClick={() => setShowPassword((visible) => !visible)}
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              aria-label={showPassword ? "Hide password" : "Show password"} title={showPassword ? "Hide password" : "Show password"}>
              {showPassword ? (
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 3l18 18M10.6 10.7a2 2 0 002.7 2.7M9.9 4.2A10.8 10.8 0 0112 4c5.5 0 9 6 9 8a10 10 0 01-2.1 3.2M6.6 6.6A10.7 10.7 0 003 12c0 2 3.5 8 9 8a9.8 9.8 0 004.1-.9" />
                </svg>
              ) : (
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 12c0-2 3.5-8 9-8s9 6 9 8-3.5 8-9 8-9-6-9-8z" /><circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          </div>
        </label>
        {error && <div className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <button type="submit" disabled={loading || !username.trim() || !password} className="w-full rounded bg-navy-800 px-4 py-2.5 text-sm font-bold text-white hover:bg-navy-700 disabled:opacity-50">
          {loading ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
