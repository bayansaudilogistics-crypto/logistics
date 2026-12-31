export class ApiError extends Error {
  constructor(public status: number, public detail: any) {
    super(typeof detail === "string" ? detail : detail?.message ?? `HTTP ${status}`);
  }
}

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "include",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let detail: any = res.statusText;
    try {
      const j = await res.json();
      detail = j.detail ?? j;
      // FastAPI 422: [{loc, msg}] -> readable message
      if (Array.isArray(detail)) detail = detail.map((d: any) => d.msg?.replace(/^Value error, /, "")).join("; ");
    } catch { /* not json */ }
    if (res.status === 401 && url !== "/api/auth/login" && url !== "/api/auth/logout") {
      window.dispatchEvent(new Event("auth:expired"));
    }
    throw new ApiError(res.status, detail);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  get: <T,>(u: string) => req<T>("GET", u),
  post: <T,>(u: string, b?: unknown) => req<T>("POST", u, b ?? {}),
  put: <T,>(u: string, b: unknown) => req<T>("PUT", u, b),
  patch: <T,>(u: string, b: unknown) => req<T>("PATCH", u, b),
  del: <T,>(u: string) => req<T>("DELETE", u),
};
