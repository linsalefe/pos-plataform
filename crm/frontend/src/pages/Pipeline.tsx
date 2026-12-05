import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { Cabecalho, useApp } from "../App";
import { Badge, brl, desde, dt, Erro, n, Spinner } from "../ui";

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

  const carregar = () => api("/pipeline", { params: { funil_id: funil, q: busca, curso, por_etapa: 40 } }).then(setD).catch((e) => setErro(e.message));
  useEffect(() => { localStorage.setItem("crm_funil", funil); setD(null); carregar(); }, [funil, busca, curso]);
  useEffect(() => { const t = setTimeout(() => setBusca(q), 400); return () => clearTimeout(t); }, [q]);

  const nativo = d?.funil?.modo === "nativo";
  const soltar = async (etapa: string) => {
    if (!arrastando || arrastando.etapa?.trim() === etapa.trim()) return;
    try { await api(`/leads/${arrastando.id}/etapa`, { method: "POST", body: { etapa } }); carregar(); }
    catch (e: any) { alert(e.message); }
    setArrastando(null);
  };

  return (
    <div className="flex h-screen flex-col">
      <Cabecalho titulo="Pipeline" sub={d ? (nativo ? "Funil nativo: arraste os cards para mudar de etapa" : "Espelho da Exact: as etapas mudam lá e aparecem aqui em até 10 min") : ""}>
        <input className="inp w-56" placeholder="Buscar nome ou telefone…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="inp max-w-52" value={curso} onChange={(e) => setCurso(e.target.value)}>
          <option value="">Todos os cursos</option>
          {meta.cursos.map((c) => <option key={c.sub_origem} value={c.sub_origem}>{c.nome}</option>)}
        </select>
        <select className="inp" value={funil} onChange={(e) => setFunil(e.target.value)}>
          {ativos.map((f) => <option key={f.id} value={f.id}>{f.nome.trim()} ({n(f.leads)})</option>)}
        </select>
      </Cabecalho>
      {erro && <Erro msg={erro} />}
      {!d ? <Spinner /> : (
        <div className="flex flex-1 gap-3 overflow-x-auto p-4">
          {d.colunas.map((c: any) => (
            <div key={c.nome} className="flex w-72 shrink-0 flex-col rounded-xl bg-slate-100"
              onDragOver={(e) => nativo && e.preventDefault()} onDrop={() => soltar(c.nome)}>
              <div className="flex items-center justify-between px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${c.tipo === "ganho" ? "bg-emerald-500" : c.tipo === "perdido" ? "bg-red-400" : "bg-indigo-400"}`} />
                  <span className="text-sm font-semibold">{c.nome.trim()}</span>
                </div>
                <span className="rounded-full bg-white px-2 text-xs font-medium tabular-nums text-slate-600">{n(c.total)}</span>
              </div>
              {c.valor > 0 && <div className="-mt-1 px-3 pb-1 text-xs text-slate-500">{brl(c.valor)} previsto</div>}
              <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
                {c.cards.map((l: any) => (
                  <div key={l.id} draggable={nativo} onDragStart={() => setArrastando(l)} onClick={() => nav(`/leads/${l.id}`)}
                    className="cursor-pointer rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm hover:border-indigo-300 hover:shadow">
                    <div className="truncate text-sm font-medium">{l.nome}</div>
                    <div className="truncate text-xs text-slate-500">{l.curso}</div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      {l.reuniao_vigente && <Badge cor="blue">📅 {dt(l.reuniao_vigente)}</Badge>}
                      {l.tarefas_abertas > 0 && <Badge cor="amber">{l.tarefas_abertas} tarefa(s)</Badge>}
                      {l.responsavel && <Badge cor="violet">{l.responsavel}</Badge>}
                    </div>
                    <div className="mt-1.5 flex justify-between text-[11px] text-slate-400">
                      <span className="truncate">{l.sdr_nome || "sem SDR"}</span>
                      <span title="Tempo na etapa">{desde(l.etapa_desde || l.registrado_em)}</span>
                    </div>
                  </div>
                ))}
                {c.total > c.cards.length && <div className="py-1 text-center text-xs text-slate-500">+ {n(c.total - c.cards.length)} na lista de Leads</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
