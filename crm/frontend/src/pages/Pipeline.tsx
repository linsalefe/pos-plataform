import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarClock, Clock, Columns3, ListTodo, Search } from "lucide-react";
import { api } from "../api";
import { Cabecalho, useApp } from "../App";
import { Avatar, brl, desde, dt, Erro, n } from "../ui";

export default function Pipeline() {
  const { meta } = useApp();
  const nav = useNavigate();
  const ativos = meta.funis.filter((f) => f.ativo);
  const [funil, setFunil] = useState(() => localStorage.getItem("crm_funil") || String(ativos.find((f) => /p[oó]s/i.test(f.nome))?.id || ativos[0]?.id || ""));
  const [q, setQ] = useState("");
  const [busca, setBusca] = useState("");
  const [curso, setCurso] = useState("");
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [arrastando, setArrastando] = useState<any>(null);
  const [sobre, setSobre] = useState("");

  const carregar = () => api("/pipeline", { params: { funil_id: funil, q: busca, curso, por_etapa: 40 } }).then(setD).catch((e) => setErro(e.message));
  useEffect(() => { localStorage.setItem("crm_funil", funil); setD(null); carregar(); }, [funil, busca, curso]);
  useEffect(() => { const t = setTimeout(() => setBusca(q), 400); return () => clearTimeout(t); }, [q]);

  const nativo = d?.funil?.modo === "nativo";
  const soltar = async (etapa: string) => {
    setSobre("");
    if (!arrastando || arrastando.etapa?.trim() === etapa.trim()) return;
    try { await api(`/leads/${arrastando.id}/etapa`, { method: "POST", body: { etapa } }); carregar(); }
    catch (e: any) { alert(e.message); }
    setArrastando(null);
  };

  return (
    <div className="flex h-[calc(100vh-57px)] flex-col lg:h-screen">
      <Cabecalho titulo="Pipeline" icone={<Columns3 size={20} />}
        sub={d ? (nativo ? "Funil nativo: arraste os cards para mudar de etapa" : "Espelho da Exact: as etapas mudam lá e aparecem aqui em até 10 min") : "Carregando funil…"}>
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="inp w-60 pl-9" placeholder="Buscar nome ou telefone…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="inp max-w-52" value={curso} onChange={(e) => setCurso(e.target.value)}>
          <option value="">Todos os cursos</option>
          {meta.cursos.map((c) => <option key={c.sub_origem} value={c.sub_origem}>{c.nome}</option>)}
        </select>
        <select className="inp font-medium" value={funil} onChange={(e) => setFunil(e.target.value)}>
          {ativos.map((f) => <option key={f.id} value={f.id}>{f.nome.trim()} ({n(f.leads)})</option>)}
        </select>
      </Cabecalho>
      {erro && <Erro msg={erro} />}
      <div className="flex flex-1 gap-4 overflow-x-auto px-6 pb-6 pt-4 lg:px-8">
        {!d ? Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="w-72 shrink-0 space-y-2 rounded-2xl bg-slate-100/80 p-3">
            <div className="skeleton h-6 w-32" />{Array.from({ length: 4 - (i % 2) }).map((_, j) => <div key={j} className="skeleton h-24" />)}
          </div>
        )) : d.colunas.map((c: any, ci: number) => {
          const cor = c.tipo === "ganho" ? "bg-emerald-500" : c.tipo === "perdido" ? "bg-red-400" : "bg-brand-500";
          return (
            <div key={c.nome} style={{ animationDelay: `${ci * 0.05}s` }}
              className={`flex w-72 shrink-0 animate-rise flex-col rounded-2xl border transition-colors duration-200 ${sobre === c.nome ? "border-brand-300 bg-brand-50" : "border-transparent bg-slate-100/80"}`}
              onDragOver={(e) => { if (nativo) { e.preventDefault(); setSobre(c.nome); } }} onDragLeave={() => setSobre("")} onDrop={() => soltar(c.nome)}>
              <div className="px-3 pb-2 pt-3">
                <div className="flex items-center justify-between">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-white ${cor}`} />
                    <span className="truncate text-sm font-semibold text-ink">{c.nome.trim()}</span>
                  </div>
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-600 shadow-sm">{n(c.total)}</span>
                </div>
                {c.valor > 0 && <div className="mt-1 pl-[18px] text-xs font-medium text-emerald-600">{brl(c.valor)} previsto</div>}
                <div className="mt-2 h-0.5 overflow-hidden rounded-full bg-slate-200"><div className={`bar-grow h-full ${cor}`} style={{ width: `${Math.min(100, (c.total / Math.max(...d.colunas.map((x: any) => x.total), 1)) * 100)}%` }} /></div>
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
                {c.cards.length === 0 && <div className="rounded-xl border-2 border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">Vazio</div>}
                {c.cards.map((l: any, i: number) => (
                  <div key={l.id} draggable={nativo} onDragStart={() => setArrastando(l)} onDragEnd={() => { setArrastando(null); setSobre(""); }} onClick={() => nav(`/leads/${l.id}`)}
                    style={{ animationDelay: `${0.1 + ci * 0.05 + Math.min(i, 8) * 0.03}s` }}
                    className={`card card-hover group animate-rise cursor-pointer !rounded-xl p-3 ${arrastando?.id === l.id ? "rotate-2 opacity-50" : ""} ${nativo ? "active:cursor-grabbing" : ""}`}>
                    <div className="flex items-start gap-2.5">
                      <Avatar nome={l.nome} tam={7} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-ink transition-colors group-hover:text-brand-700">{l.nome}</div>
                        <div className="truncate text-xs text-slate-500">{l.curso}</div>
                      </div>
                    </div>
                    {(l.reuniao_vigente || l.tarefas_abertas > 0 || l.responsavel) && (
                      <div className="mt-2 flex flex-wrap items-center gap-1">
                        {l.reuniao_vigente && <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-1.5 py-0.5 text-[11px] font-medium text-brand-700"><CalendarClock size={11} />{dt(l.reuniao_vigente)}</span>}
                        {l.tarefas_abertas > 0 && <span className="inline-flex items-center gap-1 rounded-md bg-accent-50 px-1.5 py-0.5 text-[11px] font-medium text-accent-600"><ListTodo size={11} />{l.tarefas_abertas}</span>}
                        {l.responsavel && <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-700">{l.responsavel}</span>}
                      </div>
                    )}
                    <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-400">
                      <span className="truncate">{l.sdr_nome || "sem SDR"}</span>
                      <span className="flex items-center gap-1" title="Tempo na etapa"><Clock size={11} />{desde(l.etapa_desde || l.registrado_em)}</span>
                    </div>
                  </div>
                ))}
                {c.total > c.cards.length && <button onClick={() => nav(`/leads?funil_id=${funil}&etapa=${encodeURIComponent(c.nome)}`)} className="w-full rounded-lg py-1.5 text-center text-xs font-medium text-brand-600 transition hover:bg-white">+ {n(c.total - c.cards.length)} na lista de Leads</button>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
