import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import App from "./App";
import { ApiError, api } from "./api";
import { AppProvider } from "./context";
import "./index.css";
import Login from "./components/Login";

type TrackerUser = { full_name: string; username: string; role_name: string | null; is_developer: boolean };
const IDLE_TIMEOUT_MS = 15 * 60 * 1000;

function Root() {
  const [user, setUser] = useState<TrackerUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionError, setSessionError] = useState("");
  const clearSession = useCallback(() => {
    localStorage.removeItem("tracker_user");
    setUser(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!localStorage.getItem("tracker_user")) {
      setCheckingSession(false);
      return;
    }
    api.get<TrackerUser>("/api/auth/me")
      .then((currentUser) => {
        if (cancelled) return;
        localStorage.setItem("tracker_user", JSON.stringify(currentUser));
        setUser(currentUser);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) clearSession();
        else setSessionError(error instanceof Error ? error.message : "Unable to verify the session");
      })
      .finally(() => { if (!cancelled) setCheckingSession(false); });
    return () => { cancelled = true; };
  }, [clearSession]);

  useEffect(() => {
    const onExpired = () => clearSession();
    const onStorage = (event: StorageEvent) => {
      if (event.key === "tracker_user" && event.newValue === null) clearSession();
    };
    window.addEventListener("auth:expired", onExpired);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("auth:expired", onExpired);
      window.removeEventListener("storage", onStorage);
    };
  }, [clearSession]);

  const logout = useCallback(async () => {
    try {
      await api.post("/api/auth/logout");
    } catch (error) {
      console.error("Unable to revoke the session during logout", error);
    } finally {
      clearSession();
    }
  }, [clearSession]);

  useEffect(() => {
    if (!user) return;
    let timeout: number | undefined;
    const resetTimeout = () => {
      if (timeout !== undefined) window.clearTimeout(timeout);
      timeout = window.setTimeout(() => { void logout(); }, IDLE_TIMEOUT_MS);
    };
    const activityEvents = ["mousedown", "mousemove", "keydown", "scroll", "touchstart"];
    activityEvents.forEach((eventName) => window.addEventListener(eventName, resetTimeout, { passive: true }));
    resetTimeout();
    return () => {
      if (timeout !== undefined) window.clearTimeout(timeout);
      activityEvents.forEach((eventName) => window.removeEventListener(eventName, resetTimeout));
    };
  }, [user, logout]);

  if (checkingSession) return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Checking session…</div>;
  if (sessionError) return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-sm text-red-700">
      <p>Unable to verify your session: {sessionError}</p>
      <button className="rounded bg-navy-800 px-4 py-2 font-semibold text-white" onClick={() => window.location.reload()}>Retry</button>
    </div>
  );
  if (!user) return <Login onLogin={setUser} />;
  return (
    <BrowserRouter>
      <AppProvider>
        <App
          isDeveloper={user.is_developer || user.username.toLowerCase() === "developer"}
          currentUser={user}
          onLogout={() => { void logout(); }}
        />
      </AppProvider>
    </BrowserRouter>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
