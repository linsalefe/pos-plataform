import { createContext, useContext, useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { CalendarDays, CheckSquare, Columns3, ExternalLink, LayoutDashboard, LogOut, Menu, Settings, Users, Workflow, X } from "lucide-react";
import { api, getToken, setToken, Usuario } from "./api";
import { Avatar } from "./ui";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Pipeline from "./pages/Pipeline";
import Leads from "./pages/Leads";
import LeadFicha from "./pages/LeadFicha";
import Agenda from "./pages/Agenda";
import Tarefas from "./pages/Tarefas";
import Config from "./pages/Config";
import Funis from "./pages/Funis";

export type Meta = {
  funis: { id: number; nome: string; ativo: boolean; modo: string; ordem: number; leads: number; nome_exact?: string | null; editado?: boolean }[];
  etapas: { id: number; funil_id: number; nome: string; posicao: number; tipo: string; ativo: boolean; nome_exact?: string | null; editado?: boolean }[];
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
  { to: "/", rot: "Dashboard", ic: LayoutDashboard },
  { to: "/pipeline", rot: "Pipeline", ic: Columns3 },
  { to: "/leads", rot: "Leads", ic: Users },
  { to: "/agenda", rot: "Agenda", ic: CalendarDays },
  { to: "/tarefas", rot: "Tarefas", ic: CheckSquare },
];

const PAPEL: Record<string, string> = { sdr: "SDR", consultora: "Consultora", ia: "IA", gestao: "Gestão", outro: "Equipe" };

function Abertura() {
  return (
    <div className="grid min-h-screen place-items-center bg-paper">
      <div className="flex animate-pop flex-col items-center gap-5">
        <img src="/logo-cenat.png" alt="CENAT" className="h-10 w-auto" />
        <div className="h-1 w-40 overflow-hidden rounded-full bg-brand-100"><div className="skeleton h-full w-full !bg-[linear-gradient(90deg,transparent,#2e70a0,transparent)]" /></div>
      </div>
    </div>
  );
}

export default function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [carregando, setCarregando] = useState(!!getToken());
  const [menuAberto, setMenuAberto] = useState(false);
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
  useEffect(() => setMenuAberto(false), [loc.pathname]);

  const entrar = (u: Usuario) => { setUsuario(u); recarregarMeta(); nav("/"); };
  const sair = () => { setToken(null); setUsuario(null); nav("/login"); };

  if (carregando) return <Abertura />;
  if (!usuario) return loc.pathname === "/login" ? <Login onEntrar={entrar} /> : <Navigate to="/login" replace />;
  if (!meta) return <Abertura />;

  const itens = [...MENU, ...(usuario.admin ? [{ to: "/funis", rot: "Funis e etapas", ic: Workflow }, { to: "/config", rot: "Configurações", ic: Settings }] : [])];
  // A ficha do lead anima junto com a lista de leads; o resto anima por rota.
  const chave = loc.pathname.startsWith("/leads/") ? "/ficha" + loc.pathname : loc.pathname;

  return (
    <C.Provider value={{ usuario, meta, recarregarMeta, sair }}>
      <div className="flex min-h-screen bg-paper">
        {menuAberto && <div className="fixed inset-0 z-30 animate-fade bg-ink/30 backdrop-blur-sm lg:hidden" onClick={() => setMenuAberto(false)} />}
        <aside className={`fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-slate-200/70 bg-white transition-transform duration-300 ease-[cubic-bezier(.22,1,.36,1)] lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${menuAberto ? "translate-x-0 shadow-2xl" : "-translate-x-full"}`}>
          <div className="flex items-center justify-between px-6 pb-4 pt-6">
            <div>
              <img src="/logo-cenat.png" alt="CENAT" className="h-8 w-auto" />
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-accent-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent-600">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-500" />CRM Comercial
              </div>
            </div>
            <button className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 lg:hidden" onClick={() => setMenuAberto(false)}><X size={18} /></button>
          </div>

          <nav className="mt-2 flex-1 space-y-1 px-3">
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-400">Menu</div>
            {itens.map((m, i) => (
              <NavLink key={m.to} to={m.to} end={m.to === "/"} style={{ animationDelay: `${0.05 + i * 0.04}s` }}
                className={({ isActive }) => `nav-item flex animate-rise items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${isActive ? "ativo bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-50 hover:text-ink"}`}>
                {({ isActive }) => <><m.ic size={18} strokeWidth={isActive ? 2.3 : 1.8} className={`transition-transform duration-300 ${isActive ? "scale-110 text-brand-600" : "text-slate-400"}`} />{m.rot}</>}
              </NavLink>
            ))}
          </nav>

          <div className="m-3 rounded-2xl bg-gradient-to-br from-ink to-brand-800 p-3 text-white">
            <div className="flex items-center gap-3">
              <Avatar nome={usuario.nome} tam={10} />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{usuario.nome}</div>
                <div className="truncate text-xs text-white/60">{PAPEL[usuario.papel] || usuario.papel}{usuario.admin ? " · admin" : ""}</div>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-1.5 text-xs">
              <a className="flex items-center justify-center gap-1.5 rounded-lg bg-white/10 py-1.5 transition hover:bg-white/20" href="https://hub.cenatdata.online" target="_blank"><ExternalLink size={13} />Hub</a>
              <button className="flex items-center justify-center gap-1.5 rounded-lg bg-white/10 py-1.5 transition hover:bg-accent-500" onClick={sair}><LogOut size={13} />Sair</button>
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200/70 bg-white/80 px-4 py-3 backdrop-blur lg:hidden">
            <button className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100" onClick={() => setMenuAberto(true)}><Menu size={20} /></button>
            <img src="/logo-cenat.png" alt="CENAT" className="h-6 w-auto" />
          </div>
          <div key={chave} className="animate-page-in">
            <Routes location={loc}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/pipeline" element={<Pipeline />} />
              <Route path="/leads" element={<Leads />} />
              <Route path="/leads/:id" element={<LeadFicha />} />
              <Route path="/agenda" element={<Agenda />} />
              <Route path="/tarefas" element={<Tarefas />} />
              <Route path="/config" element={<Config />} />
              <Route path="/funis" element={<Funis />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>
        </main>
      </div>
    </C.Provider>
  );
}

export function Cabecalho({ titulo, sub, children, icone }: { titulo: string; sub?: string; children?: React.ReactNode; icone?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 px-6 pb-2 pt-7 lg:px-8">
      <div className="flex items-center gap-3">
        {icone && <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 text-white shadow-lg shadow-brand-700/20">{icone}</div>}
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{titulo}</h1>
          {sub && <p className="text-sm text-slate-500">{sub}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
