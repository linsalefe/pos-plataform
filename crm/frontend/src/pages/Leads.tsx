import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CalendarClock, ChevronLeft, ChevronRight, Search, Users } from "../icons";
import { api } from "../api";
import { Cabecalho, useApp } from "../App";
import { Avatar, desde, dt, Erro, n, Vazio } from "../ui";

export default function Leads() {
  const { meta } = useApp();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const f = Object.fromEntries(sp.entries());
  const [q, setQ] = useState(f.q || "");
  const [d, setD] = useState<any>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const set = (k: string, v: string) => { const x = new URLSearchParams(sp); v ? x.set(k, v) : x.delete(k); if (k !== "pagina") x.delete("pagina"); setSp(x); };

  useEffect(() => { setErro(""); setCarregando(true); api("/leads", { params: { ...f, por: 50 } }).then(setD).catch((e) => setErro(e.message)).finally(() => setCarregando(false)); }, [sp]);
  useEffect(() => { const t = setTimeout(() => q !== (f.q || "") && set("q", q), 400); return () => clearTimeout(t); }, [q]);

  const etapas = meta.etapas.filter((e) => String(e.funil_id) === f.funil_id && e.ativo);
  const pagina = Number(f.pagina || 1);
  const paginas = d ? Math.max(1, Math.ceil(d.total / 50)) : 1;

  return (
    <div className="pb-10">
      <Cabecalho titulo="Leads" icone={<Users size={20} />} sub={d ? `${n(d.total)} leads encontrados` : "Buscando…"}>
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="inp w-72 pl-9" placeholder="Nome, telefone ou id…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </Cabecalho>
      <div className="flex flex-wrap items-center gap-2 px-6 pt-3 lg:px-8">
        <select className="inp" value={f.funil_id || ""} onChange={(e) => { const x = new URLSearchParams(sp); e.target.value ? x.set("funil_id", e.target.value) : x.delete("funil_id"); x.delete("etapa"); x.delete("pagina"); setSp(x); }}>
          <option value="">Todos os funis</option>
          {meta.funis.map((x) => <option key={x.id} value={x.id}>{x.nome.trim()}</option>)}
        </select>
        {etapas.length > 0 && <select className="inp animate-pop" value={f.etapa || ""} onChange={(e) => set("etapa", e.target.value)}>
          <option value="">Todas as etapas</option>
          {etapas.map((e) => <option key={e.id} value={e.nome}>{e.nome.trim()}</option>)}
        </select>}
        <select className="inp max-w-56" value={f.curso || ""} onChange={(e) => set("curso", e.target.value)}>
          <option value="">Todos os cursos</option>
          {meta.cursos.map((c) => <option key={c.sub_origem} value={c.sub_origem}>{c.nome}</option>)}
        </select>
        <select className="inp max-w-48" value={f.origem || ""} onChange={(e) => set("origem", e.target.value)}>
          <option value="">Todas as origens</option>
          {meta.origens.map((o) => <option key={o.origem} value={o.origem}>{o.origem}</option>)}
        </select>
        <select className="inp" value={f.responsavel || ""} onChange={(e) => set("responsavel", e.target.value)}>
          <option value="">Qualquer responsável</option>
          {meta.usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
        </select>
        <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-surface px-2 py-0.5">
          <span className="text-xs text-slate-500">Entrada</span>
          <input type="date" className="inp border-0 px-1 shadow-none focus:shadow-none" value={f.de || ""} onChange={(e) => set("de", e.target.value)} />
          <span className="text-xs text-slate-400">→</span>
          <input type="date" className="inp border-0 px-1 shadow-none focus:shadow-none" value={f.ate || ""} onChange={(e) => set("ate", e.target.value)} />
        </div>
        <select className="inp" value={f.ordem || "recentes"} onChange={(e) => set("ordem", e.target.value)}>
          <option value="recentes">Mais recentes</option><option value="atualizados">Atualizados</option>
          <option value="parados">Parados há mais tempo</option><option value="nome">Nome</option>
        </select>
      </div>
      {erro && <Erro msg={erro} />}
      <div className="px-6 pt-5 lg:px-8">
        <div className={`card overflow-hidden transition-opacity duration-300 ${carregando && d ? "opacity-50" : ""}`}>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr>{["Lead", "Curso", "Funil / etapa", "SDR", "Responsável", "Entrou", "Reunião"].map((c) => <th key={c} className="th">{c}</th>)}</tr></thead>
              <tbody key={sp.toString()}>
                {!d && Array.from({ length: 10 }).map((_, i) => (
                  <tr key={i}><td className="td" colSpan={7}><div className="skeleton h-8" style={{ opacity: 1 - i * 0.08 }} /></td></tr>
                ))}
                {d?.itens.map((l: any, i: number) => (
                  <tr key={l.id} className="group animate-rise cursor-pointer hover:bg-brand-50/50" style={{ animationDelay: `${Math.min(i, 15) * 0.02}s` }} onClick={() => nav(`/leads/${l.id}`)}>
                    <td className="td">
                      <div className="flex items-center gap-2.5">
                        <Avatar nome={l.nome} />
                        <div><div className="font-semibold text-ink transition-colors group-hover:text-brand-700">{l.nome}</div><div className="text-xs text-slate-500">{l.telefone1}</div></div>
                      </div>
                    </td>
                    <td className="td max-w-56 truncate text-slate-600">{l.curso}</td>
                    <td className="td"><div className="text-[11px] uppercase tracking-wide text-slate-400">{l.funil?.trim()}</div><div className="font-medium">{l.etapa?.trim()} <span className="text-xs font-normal text-slate-400">· {desde(l.etapa_desde)}</span></div></td>
                    <td className="td text-slate-600">{l.sdr_nome || "—"}</td>
                    <td className="td text-slate-600">{l.responsavel || "—"}</td>
                    <td className="td whitespace-nowrap text-slate-600">{dt(l.registrado_em)}</td>
                    <td className="td">{l.reuniao_vigente ? <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-1.5 py-0.5 text-xs font-medium text-brand-700"><CalendarClock size={12} />{dt(l.reuniao_vigente)}</span> : <span className="text-slate-300">—</span>}</td>
                  </tr>
                ))}
                {d?.itens.length === 0 && <tr><td colSpan={7}><Vazio icone={<Search size={20} />} titulo="Nenhum lead com esses filtros" sub="Tente ampliar o período ou limpar algum filtro." /></td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        {d && d.total > 0 && (
          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="text-slate-500">Mostrando {n((pagina - 1) * 50 + 1)}–{n(Math.min(pagina * 50, d.total))} de {n(d.total)}</span>
            <div className="flex items-center gap-2">
              <button className="btn-s" disabled={pagina <= 1} onClick={() => set("pagina", String(pagina - 1))}><ChevronLeft size={15} />Anterior</button>
              <span className="rounded-lg bg-surface px-3 py-1.5 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">{pagina} / {paginas}</span>
              <button className="btn-s" disabled={pagina >= paginas} onClick={() => set("pagina", String(pagina + 1))}>Próxima<ChevronRight size={15} /></button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
