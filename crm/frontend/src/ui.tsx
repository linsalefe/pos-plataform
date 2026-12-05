import { ReactNode, useEffect } from "react";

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

export function Spinner({ txt = "Carregando…" }: { txt?: string }) {
  return <div className="flex items-center gap-2 p-8 text-sm text-slate-500"><span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />{txt}</div>;
}

export function Erro({ msg }: { msg: string }) {
  return <div className="m-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{msg}</div>;
}

const CORES: Record<string, string> = {
  slate: "bg-slate-100 text-slate-700", green: "bg-emerald-100 text-emerald-700", red: "bg-red-100 text-red-700",
  amber: "bg-amber-100 text-amber-800", blue: "bg-sky-100 text-sky-700", indigo: "bg-indigo-100 text-indigo-700", violet: "bg-violet-100 text-violet-700",
};
export function Badge({ cor = "slate", children }: { cor?: string; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${CORES[cor]}`}>{children}</span>;
}

export const TIPO_REUNIAO: Record<string, [string, string]> = {
  Vigente: ["Agendada", "blue"], Concluido: ["Realizada", "green"], NaoOcorreu: ["No-show", "red"], Cancelada: ["Cancelada", "slate"], Reagendada: ["Reagendada", "violet"],
};

export function Modal({ titulo, onClose, children, largo }: { titulo: string; onClose: () => void; children: ReactNode; largo?: boolean }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", f); return () => removeEventListener("keydown", f);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 pt-16" onMouseDown={onClose}>
      <div className={`card w-full ${largo ? "max-w-3xl" : "max-w-md"} p-5`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><h3 className="font-semibold">{titulo}</h3><button className="text-slate-400 hover:text-slate-600" onClick={onClose}>✕</button></div>
        {children}
      </div>
    </div>
  );
}

export function Kpi({ rotulo, valor, sub, cor = "indigo", dica }: { rotulo: string; valor: ReactNode; sub?: ReactNode; cor?: string; dica?: string }) {
  const barra: Record<string, string> = { indigo: "bg-indigo-500", green: "bg-emerald-500", red: "bg-red-500", amber: "bg-amber-500", blue: "bg-sky-500", violet: "bg-violet-500", slate: "bg-slate-400" };
  return (
    <div className="card relative overflow-hidden p-4" title={dica}>
      <div className={`absolute left-0 top-0 h-full w-1 ${barra[cor]}`} />
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{rotulo}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{valor}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}
