import { useEffect, useState } from "react";
import { AlarmClock, CalendarClock, CheckCheck, CheckSquare, Inbox, ListTodo, Plus, Sun } from "../icons";
import { api } from "../api";
import { Cabecalho, useApp } from "../App";
import { Erro, Vazio } from "../ui";
import { NovaTarefa, TarefaLinha } from "./LeadFicha";

const ABAS: [string, string, any][] = [["atrasadas", "Atrasadas", AlarmClock], ["hoje", "Hoje", Sun], ["proximas", "Próximas", CalendarClock], ["", "Todas abertas", ListTodo], ["concluidas", "Concluídas", CheckCheck]];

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
    <div className="pb-10">
      <Cabecalho titulo="Tarefas" icone={<CheckSquare size={20} />} sub="Retornos, follow-ups e pendências do time">
        <button onClick={() => setMinhas(!minhas)} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-surface px-3 py-1.5 text-sm text-slate-600 shadow-sm">
          <span className={`relative h-5 w-9 rounded-full transition-colors duration-300 ${minhas ? "bg-brand-600" : "bg-slate-300"}`}>
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-surface shadow transition-all duration-300 ${minhas ? "left-[18px]" : "left-0.5"}`} />
          </span>Só as minhas
        </button>
        <button className="btn-a" onClick={() => setNova(true)}><Plus size={16} />Nova tarefa</button>
      </Cabecalho>
      <div className="px-6 pt-3 lg:px-8">
        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-surface p-1 shadow-sm">
          {ABAS.map(([k, r, Ic]) => (
            <button key={k} onClick={() => setAba(k)} className={`chip flex items-center gap-1.5 ${aba === k ? "chip-on" : ""} ${k === "atrasadas" && aba !== k ? "text-red-600" : ""}`}><Ic size={14} />{r}</button>
          ))}
        </div>
      </div>
      {erro && <Erro msg={erro} />}
      <div className="px-6 pt-4 lg:px-8">
        <div key={aba + minhas} className="card animate-page-in px-5">
          {!d && <div className="space-y-3 py-4">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-10" />)}</div>}
          {d?.itens.length === 0 && <Vazio icone={<Inbox size={20} />} titulo="Tudo em dia por aqui" sub={aba === "atrasadas" ? "Nenhuma tarefa atrasada." : "Nenhuma tarefa nesta lista."} />}
          {d && <div className="stagger">{d.itens.map((t: any) => <TarefaLinha key={t.id} t={t} onMudou={carregar} mostrarLead />)}</div>}
        </div>
      </div>
      {nova && <NovaTarefa onClose={() => setNova(false)} onOk={() => { setNova(false); carregar(); }} usuarioId={usuario.id} />}
    </div>
  );
}
