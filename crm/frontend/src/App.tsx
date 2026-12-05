import { createContext, useContext, useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { CalendarDays, CheckSquare, Columns3, ExternalLink, IconContext, LayoutDashboard, LogOut, Menu, Moon, Settings, Sun, Users, Workflow, X } from "./icons";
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
  { to: "/", rot: "Visão geral", ic: LayoutDashboard },
  { to: "/pipeline", rot: "Pipeline", ic: Columns3 },
  { to: "/leads", rot: "Leads", ic: Users },
  { to: "/agenda", rot: "Agenda", ic: CalendarDays },
  { to: "/tarefas", rot: "Tarefas", ic: CheckSquare },
];
const GESTAO = [
  { to: "/funis", rot: "Funis e etapas", ic: Workflow },
  { to: "/config", rot: "Configurações", ic: Settings },
];

export function useTema() {
  const [tema, setTema] = useState(() => document.documentElement.dataset.tema || "escuro");
  const trocar = () => {
    const t = tema === "escuro" ? "claro" : "escuro";
    document.documentElement.dataset.tema = t; localStorage.setItem("crm_tema", t); setTema(t);
  };
  return [tema, trocar] as const;
}

export function Logo({ className = "h-7" }: { className?: string }) {
  return <>
    <img src="/logo-cenat.png" alt="CENAT" className={`${className} w-auto dark:hidden`} />
    <img src="/logo-cenat-branca.png" alt="CENAT" className={`${className} hidden w-auto dark:block`} />
  </>;
}

function ItemMenu({ to, rot, ic: Ic }: { to: string; rot: string; ic: any }) {
  return (
    <NavLink to={to} end={to === "/"}
      className={({ isActive }) => `group relative flex h-9 items-center gap-2.5 rounded-lg px-2 text-[13.5px] transition ${isActive ? "bg-slate-100 font-medium text-ink" : "text-slate-500 hover:bg-slate-50 hover:text-ink"}`}>
      {({ isActive }) => <>
        {isActive && <span className="absolute inset-y-2 -left-3 w-[3px] rounded-r-full bg-accent-500" />}
        <span className={`ico h-6 w-6 transition ${isActive ? "bg-brand-100 text-brand-600" : "text-slate-400 group-hover:text-slate-600"}`}>
          <Ic size={16} weight={isActive ? "duotone" : "regular"} />
        </span>
        {rot}
      </>}
    </NavLink>
  );
}

const PAPEL: Record<string, string> = { sdr: "SDR", consultora: "Consultora", ia: "IA", gestao: "Gestão", outro: "Equipe" };

function Abertura() {
  return (
    <div className="grid min-h-screen place-items-center bg-paper">
      <div className="flex animate-pop flex-col items-center gap-5">
        <Logo className="h-10" />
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
  const [tema, trocarTema] = useTema();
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

  // A ficha do lead anima junto com a lista de leads; o resto anima por rota.
  const chave = loc.pathname.startsWith("/leads/") ? "/ficha" + loc.pathname : loc.pathname;

  return (
    <IconContext.Provider value={{ size: 16, weight: "regular" }}>
    <C.Provider value={{ usuario, meta, recarregarMeta, sair }}>
      <div className="flex min-h-screen bg-paper">
        {menuAberto && <div className="fixed inset-0 z-30 animate-fade bg-black/40 backdrop-blur-sm lg:hidden" onClick={() => setMenuAberto(false)} />}
        <aside className={`fixed inset-y-0 left-0 z-40 flex w-60 shrink-0 flex-col border-r border-line bg-surface transition-transform duration-300 ease-[cubic-bezier(.22,1,.36,1)] lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${menuAberto ? "translate-x-0 shadow-2xl" : "-translate-x-full"}`}>
          <div className="flex items-start justify-between px-5 pb-5 pt-6">
            <div>
              <Logo />
              <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-slate-500">
                <span className="h-1.5 w-1.5 rounded-full bg-accent-500" />CRM Comercial
              </div>
            </div>
            <button className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 lg:hidden" onClick={() => setMenuAberto(false)}><X size={18} /></button>
          </div>

          <nav className="flex-1 space-y-5 overflow-y-auto px-3">
            <div className="space-y-0.5">
              <div className="rotulo px-2 pb-1.5">Comercial</div>
              {MENU.map((m) => <ItemMenu key={m.to} {...m} />)}
            </div>
            {usuario.admin && <div className="space-y-0.5">
              <div className="rotulo px-2 pb-1.5">Gestão</div>
              {GESTAO.map((m) => <ItemMenu key={m.to} {...m} />)}
            </div>}
          </nav>

          <div className="space-y-3 border-t border-line p-3">
            <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
              {([["claro", Sun, "Claro"], ["escuro", Moon, "Escuro"]] as const).map(([t, Ic, r]) => (
                <button key={t} onClick={() => tema !== t && trocarTema()} className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 transition ${tema === t ? "bg-surface text-ink shadow-sm" : "text-slate-500 hover:text-ink"}`}>
                  <Ic size={14} weight={tema === t ? "fill" : "regular"} />{r}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2.5 px-1">
              <Avatar nome={usuario.nome} tam={8} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-ink">{usuario.nome}</div>
                <div className="truncate text-[11px] text-slate-500">{PAPEL[usuario.papel] || usuario.papel}{usuario.admin ? " · admin" : ""}</div>
              </div>
              <a title="Abrir o Hub" className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-ink" href="https://hub.cenatdata.online" target="_blank"><ExternalLink size={15} /></a>
              <button title="Sair" className="rounded-md p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600" onClick={sair}><LogOut size={15} /></button>
            </div>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-surface/80 px-4 py-3 backdrop-blur lg:hidden">
            <button className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100" onClick={() => setMenuAberto(true)}><Menu size={20} /></button>
            <Logo className="h-6" />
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
    </IconContext.Provider>
  );
}

/** Cabeçalho das telas: legenda pequena em caixa alta, título forte e ações à direita (padrão do Financeiro). */
export function Cabecalho({ titulo, sub, children, rotulo = "Comercial" }: { titulo: string; sub?: string; children?: React.ReactNode; icone?: React.ReactNode; rotulo?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 px-6 pb-3 pt-8 lg:px-8">
      <div>
        <p className="rotulo">{rotulo}</p>
        <h1 className="mt-1.5 text-[28px] font-semibold leading-tight tracking-tight text-ink">{titulo}</h1>
        {sub && <p className="mt-1 text-sm text-slate-500">{sub}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
