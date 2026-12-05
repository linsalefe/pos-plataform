export type Usuario = { id: number; nome: string; email: string; role: string; papel: string; admin: boolean; vendedor_id?: number | null };

const TOKEN = "crm_token";
export const getToken = () => localStorage.getItem(TOKEN);
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN, t) : localStorage.removeItem(TOKEN));

export async function api<T = any>(caminho: string, opts: { method?: string; body?: any; params?: Record<string, any> } = {}): Promise<T> {
  const url = new URL("/api" + caminho, location.origin);
  Object.entries(opts.params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  });
  const r = await fetch(url.pathname + url.search, {
    method: opts.method || "GET",
    headers: { "Content-Type": "application/json", ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (r.status === 401 && !caminho.startsWith("/auth/login")) {
    setToken(null);
    location.href = "/login";
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.detail || `Erro ${r.status}`);
  return d as T;
}
