import { useState } from "react";
import { api, ApiError } from "../api";

export default function Login({ onLogin }: { onLogin: (user: { full_name: string; username: string; role_name: string | null }) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const user = await api.post<{ full_name: string; username: string; role_name: string | null }>("/api/auth/login", { username, password });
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
          <input type="password" autoComplete="current-password" className="mt-1 w-full rounded border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-sky-600"
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <div className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <button type="submit" disabled={loading || !username.trim() || !password} className="w-full rounded bg-navy-800 px-4 py-2.5 text-sm font-bold text-white hover:bg-navy-700 disabled:opacity-50">
          {loading ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
