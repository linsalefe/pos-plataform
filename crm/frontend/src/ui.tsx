import { ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export const n = (v: any) => (v ?? 0).toLocaleString("pt-BR");
export const brl = (v: any) => (v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
export const pct = (v: any) => (v === null || v === undefined ? "—" : `${String(v).replace(".", ",")}%`);
export function dt(v?: string | null, comHora = true) {
  if (!v) return "—";
  const d = new Date(v.replace(" ", "T"));
  if (isNaN(+d)) return v;
  return d.toLocaleString("pt-BR", comHora ? { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" } : { day: "2-digit", month: "2-digit", year: "2-digit" });
}
export function desde(v?: string | null) {
  if (!v) return "";
  const dias = Math.floor((Date.now() - +new Date(v.replace(" ", "T"))) / 864e5);
  return dias <= 0 ? "hoje" : dias === 1 ? "1 dia" : `${dias} dias`;
}
export const hojeISO = (delta = 0) => {
  const d = new Date(); d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const tel = (t?: string | null) => (t || "").replace(/\D/g, "");
export const iniciais = (nome?: string | null) =>
  (nome || "?").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

/** Conta de 0 (ou do valor anterior) até `alvo` com easing. */
export function useContagem(alvo: number, ms = 900) {
  const [v, setV] = useState(0);
  const de = useRef(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setV(alvo); de.current = alvo; return; }
    const ini = performance.now(); const origem = de.current; let raf = 0;
    const passo = (t: number) => {
      const p = Math.min(1, (t - ini) / ms); const e = 1 - Math.pow(1 - p, 4);
      const atual = origem + (alvo - origem) * e;
      setV(atual); de.current = atual;
      if (p < 1) raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [alvo, ms]);
  return v;
}

export function Conta({ valor, fmt = n }: { valor: number; fmt?: (v: number) => string }) {
  const v = useContagem(valor || 0);
  return <>{fmt(Math.round(v))}</>;
}

export function Spinner({ txt = "Carregando…" }: { txt?: string }) {
  return (
    <div className="flex items-center gap-2.5 p-8 text-sm text-slate-500">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />{txt}
    </div>
  );
}

export function Esqueleto({ linhas = 6, kpis = false }: { linhas?: number; kpis?: boolean }) {
  return (
    <div className="animate-fade space-y-4 p-6">
      {kpis && <div className="grid grid-cols-2 gap-3 md:grid-cols-4 min-[1800px]:grid-cols-8">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton h-24" />)}</div>}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="skeleton h-72 lg:col-span-2" /><div className="skeleton h-72" />
      </div>
      {Array.from({ length: linhas }).map((_, i) => <div key={i} className="skeleton h-12" style={{ opacity: 1 - i * 0.12 }} />)}
    </div>
  );
}

export function Erro({ msg }: { msg: string }) {
  return <div className="m-6 animate-pop rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{msg}</div>;
}

const CORES: Record<string, string> = {
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  blue: "bg-brand-50 text-brand-700 ring-brand-200",
  indigo: "bg-brand-50 text-brand-700 ring-brand-200",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
  orange: "bg-accent-50 text-accent-600 ring-accent-100",
};
export function Badge({ cor = "slate", children }: { cor?: string; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${CORES[cor] || CORES.slate}`}>{children}</span>;
}

export function Avatar({ nome, tam = 8 }: { nome?: string | null; tam?: number }) {
  const cores = ["from-brand-500 to-brand-700", "from-accent-400 to-accent-600", "from-emerald-500 to-emerald-700", "from-violet-500 to-violet-700", "from-sky-500 to-brand-600"];
  const i = [...(nome || "")].reduce((a, c) => a + c.charCodeAt(0), 0) % cores.length;
  const px = { 6: "h-6 w-6 text-[10px]", 7: "h-7 w-7 text-[11px]", 8: "h-8 w-8 text-xs", 10: "h-10 w-10 text-sm", 12: "h-12 w-12 text-base" }[tam] || "h-8 w-8 text-xs";
  return <span className={`grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-semibold text-white shadow-sm ${cores[i]} ${px}`}>{iniciais(nome)}</span>;
}

export const TIPO_REUNIAO: Record<string, [string, string]> = {
  Vigente: ["Agendada", "blue"], Concluido: ["Realizada", "green"], NaoOcorreu: ["No-show", "red"], Cancelada: ["Cancelada", "slate"], Reagendada: ["Reagendada", "violet"],
};

export function Modal({ titulo, onClose, children, largo }: { titulo: string; onClose: () => void; children: ReactNode; largo?: boolean }) {
  const [saindo, setSaindo] = useState(false);
  const fechar = () => { setSaindo(true); setTimeout(onClose, 160); };
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && fechar();
    addEventListener("keydown", f); return () => removeEventListener("keydown", f);
  }, []);
  return createPortal(
    <div className={`fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 pt-[12vh] backdrop-blur-[3px] transition-opacity duration-150 ${saindo ? "opacity-0" : "animate-fade"}`} onMouseDown={fechar}>
      <div className={`card w-full ${largo ? "max-w-3xl" : "max-w-md"} p-6 shadow-2xl transition-all duration-150 ${saindo ? "translate-y-2 scale-[.97] opacity-0" : "animate-pop"}`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <h3 className="text-base font-semibold">{titulo}</h3>
          <button className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" onClick={fechar}><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

const TOM: Record<string, { ic: string; bar: string }> = {
  indigo: { ic: "bg-brand-50 text-brand-600", bar: "from-brand-400 to-brand-600" },
  blue: { ic: "bg-sky-50 text-sky-600", bar: "from-sky-400 to-sky-600" },
  violet: { ic: "bg-violet-50 text-violet-600", bar: "from-violet-400 to-violet-600" },
  green: { ic: "bg-emerald-50 text-emerald-600", bar: "from-emerald-400 to-emerald-600" },
  red: { ic: "bg-red-50 text-red-500", bar: "from-red-400 to-red-500" },
  amber: { ic: "bg-accent-50 text-accent-500", bar: "from-accent-400 to-accent-600" },
  slate: { ic: "bg-slate-100 text-slate-500", bar: "from-slate-300 to-slate-400" },
};

export function Kpi({ rotulo, valor, sub, cor = "indigo", dica, icone, destaque }: {
  rotulo: string; valor: number; sub?: ReactNode; cor?: string; dica?: string; icone?: ReactNode; destaque?: boolean;
}) {
  const t = TOM[cor] || TOM.indigo;
  if (destaque) {
    return (
      <div className="card-hover relative overflow-hidden rounded-2xl bg-gradient-to-br from-ink via-brand-900 to-brand-700 p-4 text-white shadow-lift" title={dica}>
        <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-accent-500/25 blur-2xl" />
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-white/70">{rotulo}</span>
          {icone && <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/10 text-accent-400">{icone}</span>}
        </div>
        <div className="mt-2 text-3xl font-bold tabular-nums tracking-tight"><Conta valor={valor} /></div>
        {sub && <div className="mt-0.5 text-xs text-white/70">{sub}</div>}
      </div>
    );
  }
  return (
    <div className="card card-hover group relative overflow-hidden p-4" title={dica}>
      <div className={`absolute inset-x-0 bottom-0 h-0.5 origin-left scale-x-0 bg-gradient-to-r transition-transform duration-500 group-hover:scale-x-100 ${t.bar}`} />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">{rotulo}</span>
        {icone && <span className={`grid h-8 w-8 place-items-center rounded-lg ${t.ic}`}>{icone}</span>}
      </div>
      <div className="mt-2 text-3xl font-bold tabular-nums tracking-tight text-ink"><Conta valor={valor} /></div>
      {sub && <div className="mt-0.5 truncate text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function Vazio({ icone, titulo, sub }: { icone?: ReactNode; titulo: string; sub?: string }) {
  return (
    <div className="flex animate-pop flex-col items-center justify-center gap-2 py-12 text-center">
      {icone && <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-500">{icone}</div>}
      <div className="text-sm font-medium text-slate-700">{titulo}</div>
      {sub && <div className="max-w-xs text-xs text-slate-500">{sub}</div>}
    </div>
  );
}
