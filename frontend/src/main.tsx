import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { AppProvider } from "./context";
import "./index.css";
import { useState } from "react";
import Login from "./components/Login";

function Root() {
  const [user, setUser] = useState<{ full_name: string; username: string; role_name: string | null } | null>(() => {
    try { return JSON.parse(localStorage.getItem("tracker_user") || "null"); } catch { return null; }
  });

  if (!user) return <Login onLogin={setUser} />;
  return (
    <BrowserRouter>
      <AppProvider>
        <App onLogout={() => {
          localStorage.removeItem("tracker_user");
          setUser(null);
        }} />
      </AppProvider>
    </BrowserRouter>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
