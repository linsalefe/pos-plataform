import { useEffect, useState } from "react";
import { api } from "../api";
import { Cabecalho, useApp } from "../App";
import { Erro, Spinner } from "../ui";
import { NovaTarefa, TarefaLinha } from "./LeadFicha";

const ABAS = [["atrasadas", "Atrasadas"], ["hoje", "Hoje"], ["proximas", "Próximas"], ["", "Todas abertas"], ["concluidas", "Concluídas"]];

export default function Tarefas() {
  const { usuario } = useApp();
  const [aba, setAba] = useState("hoje");
  const [minhas, setMinhas] = useState(true);
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [nova, setNova] = useState(false);
  const carregar = () => api("/tarefas", { params: { status: aba === "concluidas" ? "concluida" : "aberta", quando: aba === "concluidas" ? "" : aba, minhas } }).then(setD).catch((e) => setErro(e.message));
  useEffect(() => { setD(null); carregar(); }, [aba, minhas]);
  return (
    <div>
      <Cabecalho titulo="Tarefas">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={minhas} onChange={(e) => setMinhas(e.target.checked)} />Só as minhas</label>
        <button className="btn-p" onClick={() => setNova(true)}>+ Nova tarefa</button>
      </Cabecalho>
      <div className="flex gap-1 px-6 pt-4">{ABAS.map(([k, r]) => (
        <button key={k} onClick={() => setAba(k)} className={`rounded-lg px-3 py-1.5 text-sm ${aba === k ? "bg-indigo-600 text-white" : "bg-white text-slate-600 border border-slate-200"}`}>{r}</button>
      ))}</div>
      {erro && <Erro msg={erro} />}
      {!d ? <Spinner /> : (
        <div className="p-6"><div className="card px-4">
          {d.itens.length === 0 && <div className="py-6 text-center text-sm text-slate-400">Nada aqui 🎉</div>}
          {d.itens.map((t: any) => <TarefaLinha key={t.id} t={t} onMudou={carregar} mostrarLead />)}
        </div></div>
      )}
      {nova && <NovaTarefa onClose={() => setNova(false)} onOk={() => { setNova(false); carregar(); }} usuarioId={usuario.id} />}
    </div>
  );
}
