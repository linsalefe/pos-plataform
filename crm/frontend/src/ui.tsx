import { ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "./icons";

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

// etiqueta discreta: ponto colorido + texto, fundo bem leve (estilo Attio/Linear)
const CORES: Record<string, [string, string]> = {
  slate: ["bg-slate-100 text-slate-600", "bg-slate-400"],
  green: ["bg-emerald-50 text-emerald-700", "bg-emerald-500"],
  red: ["bg-red-50 text-red-700", "bg-red-500"],
  amber: ["bg-amber-50 text-amber-700", "bg-amber-500"],
  blue: ["bg-brand-50 text-brand-600", "bg-brand-500"],
  indigo: ["bg-brand-50 text-brand-600", "bg-brand-500"],
  violet: ["bg-violet-50 text-violet-700", "bg-violet-500"],
  orange: ["bg-accent-50 text-accent-600", "bg-accent-500"],
};
export function Badge({ cor = "slate", children, ponto = true }: { cor?: string; children: ReactNode; ponto?: boolean }) {
  const [cls, dot] = CORES[cor] || CORES.slate;
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium ${cls}`}>{ponto && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} />}{children}</span>;
}

export function Avatar({ nome, tam = 8 }: { nome?: string | null; tam?: number }) {
  const cores = ["bg-brand-100 text-brand-600", "bg-accent-100 text-accent-600", "bg-emerald-100 text-emerald-700", "bg-violet-100 text-violet-700", "bg-sky-100 text-sky-700", "bg-amber-100 text-amber-700"];
  const i = [...(nome || "")].reduce((a, c) => a + c.charCodeAt(0), 0) % cores.length;
  const px = { 6: "h-6 w-6 text-[10px]", 7: "h-7 w-7 text-[11px]", 8: "h-8 w-8 text-xs", 10: "h-10 w-10 text-sm", 12: "h-12 w-12 text-base" }[tam] || "h-8 w-8 text-xs";
  return <span className={`grid shrink-0 place-items-center rounded-full font-semibold ${cores[i]} ${px}`}>{iniciais(nome)}</span>;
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
    <div className={`fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/45 p-4 pt-[12vh] backdrop-blur-[2px] transition-opacity duration-150 ${saindo ? "opacity-0" : "animate-fade"}`} onMouseDown={fechar}>
      <div className={`card w-full ${largo ? "max-w-3xl" : "max-w-md"} p-6 shadow-2xl transition-all duration-150 ${saindo ? "translate-y-2 scale-[.97] opacity-0" : "animate-pop"}`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-ink">{titulo}</h3>
          <button className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" onClick={fechar}><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

// KPI no padrão do Financeiro: rótulo, ícone num quadradinho do tom, número grande, legenda
const TOM: Record<string, string> = {
  indigo: "bg-brand-50 text-brand-600", blue: "bg-sky-50 text-sky-700", violet: "bg-violet-50 text-violet-700",
  green: "bg-emerald-50 text-emerald-600", red: "bg-red-50 text-red-600", amber: "bg-accent-50 text-accent-600",
  slate: "bg-slate-100 text-slate-500",
};

export function Kpi({ rotulo, valor, sub, cor = "indigo", dica, icone, destaque }: {
  rotulo: string; valor: number; sub?: ReactNode; cor?: string; dica?: string; icone?: ReactNode; destaque?: boolean;
}) {
  return (
    <div className={`card relative overflow-hidden p-4 ${destaque ? "!border-accent-500/40" : ""}`} title={dica}>
      {destaque && <div className="absolute inset-x-0 top-0 h-0.5 bg-accent-500" />}
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-slate-500">{rotulo}</span>
        {icone && <span className={`ico h-8 w-8 ${destaque ? "bg-accent-50 text-accent-600" : TOM[cor] || TOM.indigo}`}>{icone}</span>}
      </div>
      <div className="mt-1 font-display text-[28px] font-semibold tabular-nums tracking-tight text-ink"><Conta valor={valor} /></div>
      {sub && <div className="mt-0.5 truncate text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function Vazio({ icone, titulo, sub }: { icone?: ReactNode; titulo: string; sub?: string }) {
  return (
    <div className="flex animate-pop flex-col items-center justify-center gap-2 py-12 text-center">
      {icone && <div className="ico h-11 w-11 rounded-xl bg-slate-100 text-slate-400">{icone}</div>}
      <div className="text-sm font-medium text-slate-700">{titulo}</div>
      {sub && <div className="max-w-xs text-xs text-slate-500">{sub}</div>}
    </div>
  );
}
