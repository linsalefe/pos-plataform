import { createContext, useContext, useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api, getToken, setToken, Usuario } from "./api";
import { Spinner } from "./ui";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Pipeline from "./pages/Pipeline";
import Leads from "./pages/Leads";
import LeadFicha from "./pages/LeadFicha";
import Agenda from "./pages/Agenda";
import Tarefas from "./pages/Tarefas";
import Config from "./pages/Config";

export type Meta = {
  funis: { id: number; nome: string; ativo: boolean; modo: string; ordem: number; leads: number }[];
  etapas: { id: number; funil_id: number; nome: string; posicao: number; tipo: string; ativo: boolean }[];
  vendedores: { id: number; nome: string; email: string; ativo: boolean; papel: string; user_id: number | null }[];
  usuarios: { id: number; nome: string; email: string; role: string; papel: string }[];
  cursos: { sub_origem: string; nome: string; n: number }[];
  origens: { origem: string; n: number }[];
  motivos: { id: number; nome: string }[];
};
type Ctx = { usuario: Usuario; meta: Meta; recarregarMeta: () => void; sair: () => void };
const C = createContext<Ctx>(null as any);
export const useApp = () => useContext(C);

const MENU = [
  { to: "/", rot: "Dashboard", ic: "▦" },
  { to: "/pipeline", rot: "Pipeline", ic: "▥" },
  { to: "/leads", rot: "Leads", ic: "☰" },
  { to: "/agenda", rot: "Agenda", ic: "◷" },
  { to: "/tarefas", rot: "Tarefas", ic: "✓" },
];

export default function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [carregando, setCarregando] = useState(!!getToken());
  const loc = useLocation();
  const nav = useNavigate();

  const recarregarMeta = () => api<Meta>("/meta").then(setMeta);
  useEffect(() => {
    if (!getToken()) return;
    Promise.all([api<Usuario>("/auth/me"), api<Meta>("/meta")])
      .then(([u, m]) => { setUsuario(u); setMeta(m); })
      .catch(() => setToken(null))
      .finally(() => setCarregando(false));
  }, []);

  const entrar = (u: Usuario) => { setUsuario(u); recarregarMeta(); nav("/"); };
  const sair = () => { setToken(null); setUsuario(null); nav("/login"); };

  if (carregando) return <Spinner />;
  if (!usuario) return loc.pathname === "/login" ? <Login onEntrar={entrar} /> : <Navigate to="/login" replace />;
  if (!meta) return <Spinner />;

  return (
    <C.Provider value={{ usuario, meta, recarregarMeta, sair }}>
      <div className="flex min-h-screen">
        <aside className="sticky top-0 flex h-screen w-52 shrink-0 flex-col bg-slate-900 text-slate-300">
          <div className="flex items-center gap-2 px-4 py-5">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-600 font-bold text-white">C</div>
            <div><div className="text-sm font-semibold text-white">CRM CENAT</div><div className="text-[11px] text-slate-400">Comercial</div></div>
          </div>
          <nav className="flex-1 space-y-0.5 px-2">
            {[...MENU, ...(usuario.admin ? [{ to: "/config", rot: "Configurações", ic: "⚙" }] : [])].map((m) => (
              <NavLink key={m.to} to={m.to} end={m.to === "/"}
                className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive ? "bg-slate-800 text-white" : "hover:bg-slate-800/60 hover:text-white"}`}>
                <span className="w-4 text-center opacity-80">{m.ic}</span>{m.rot}
              </NavLink>
            ))}
          </nav>
          <div className="border-t border-slate-800 p-3 text-xs">
            <div className="truncate font-medium text-slate-200">{usuario.nome}</div>
            <div className="truncate text-slate-500">{usuario.papel}</div>
            <div className="mt-2 flex gap-3">
              <a className="text-slate-400 hover:text-white" href="https://hub.cenatdata.online" target="_blank">Hub ↗</a>
              <button className="text-slate-400 hover:text-white" onClick={sair}>Sair</button>
            </div>
          </div>
        </aside>
        <main className="min-w-0 flex-1">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/pipeline" element={<Pipeline />} />
            <Route path="/leads" element={<Leads />} />
            <Route path="/leads/:id" element={<LeadFicha />} />
            <Route path="/agenda" element={<Agenda />} />
            <Route path="/tarefas" element={<Tarefas />} />
            <Route path="/config" element={<Config />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </C.Provider>
  );
}

export function Cabecalho({ titulo, sub, children }: { titulo: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4">
      <div><h1 className="text-lg font-semibold">{titulo}</h1>{sub && <p className="text-sm text-slate-500">{sub}</p>}</div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
