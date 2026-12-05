import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, CheckCircle2, Video } from "../icons";
import { api } from "../api";
import { Cabecalho, useApp } from "../App";
import { Avatar, Badge, Erro, hojeISO, TIPO_REUNIAO, Vazio } from "../ui";

const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const FAIXA: Record<string, string> = { Vigente: "bg-brand-500", Concluido: "bg-emerald-500", NaoOcorreu: "bg-red-500", Cancelada: "bg-slate-300", Reagendada: "bg-violet-500" };

export default function Agenda() {
  const { meta } = useApp();
  const [de, setDe] = useState(hojeISO());
  const [ate, setAte] = useState(hojeISO(6));
  const [consultora, setConsultora] = useState("");
  const [tipo, setTipo] = useState("");
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  useEffect(() => { setD(null); api("/reunioes", { params: { de, ate, consultora, tipo } }).then(setD).catch((e) => setErro(e.message)); }, [de, ate, consultora, tipo]);

  const porDia: Record<string, any[]> = {};
  (d?.itens || []).forEach((r: any) => (porDia[r.inicio.slice(0, 10)] ||= []).push(r));
  const consultoras = meta.vendedores.filter((v) => v.ativo && v.papel !== "sdr");
  const atalhos: [string, string, string][] = [["Semana passada", hojeISO(-7), hojeISO(-1)], ["Hoje", hojeISO(), hojeISO()], ["Próximos 7 dias", hojeISO(), hojeISO(6)]];
  const hoje = hojeISO();

  return (
    <div className="pb-10">
      <Cabecalho titulo="Agenda de reuniões" icone={<CalendarDays size={20} />} sub={d ? `${d.itens.length} reuniões no período` : "Carregando…"}>
        <div className="flex max-w-full overflow-x-auto rounded-xl border border-slate-200 bg-surface p-1 shadow-sm">
          {atalhos.map(([r, a, b]) => <button key={r} className={`chip ${de === a && ate === b ? "chip-on" : ""}`} onClick={() => { setDe(a); setAte(b); }}>{r}</button>)}
        </div>
        <input type="date" className="inp" value={de} onChange={(e) => setDe(e.target.value)} />
        <input type="date" className="inp" value={ate} onChange={(e) => setAte(e.target.value)} />
        <select className="inp" value={consultora} onChange={(e) => setConsultora(e.target.value)}>
          <option value="">Todas as consultoras</option>{consultoras.map((c) => <option key={c.id} value={c.email}>{c.nome}</option>)}
        </select>
        <select className="inp" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="">Todos os status</option>{Object.entries(TIPO_REUNIAO).map(([k, [r]]) => <option key={k} value={k}>{r}</option>)}
        </select>
      </Cabecalho>
      {erro && <Erro msg={erro} />}
      <div className="space-y-6 px-6 pt-5 lg:px-8">
        {!d && Array.from({ length: 3 }).map((_, i) => <div key={i} className="flex gap-4"><div className="skeleton h-16 w-16" /><div className="skeleton h-40 flex-1" /></div>)}
        {d && Object.keys(porDia).length === 0 && <div className="card"><Vazio icone={<CalendarDays size={20} />} titulo="Nenhuma reunião no período" sub="Mude as datas ou os filtros acima." /></div>}
        {Object.entries(porDia).map(([dia, rs], di) => {
          const data = new Date(dia + "T12:00"); const ehHoje = dia === hoje;
          return (
            <div key={dia} className="flex animate-rise gap-4" style={{ animationDelay: `${di * 0.06}s` }}>
              <div className={`sticky top-4 flex h-[4.5rem] w-16 shrink-0 flex-col items-center justify-center self-start rounded-2xl ${ehHoje ? "bg-accent-500 text-white" : "card"}`}>
                <span className={`text-[10px] font-semibold uppercase tracking-wide ${ehHoje ? "text-white/80" : "text-slate-400"}`}>{DIAS[data.getDay()].slice(0, 3)}</span>
                <span className="text-2xl font-bold leading-none">{dia.slice(8, 10)}</span>
                <span className={`text-[10px] ${ehHoje ? "text-white/80" : "text-slate-400"}`}>{MESES[data.getMonth()]}</span>
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="mb-2 text-sm font-semibold text-slate-600">{ehHoje ? "Hoje" : DIAS[data.getDay()]} <span className="font-normal text-slate-400">· {rs.length} {rs.length === 1 ? "reunião" : "reuniões"}</span></h3>
                <div className="card divide-y divide-slate-100 overflow-hidden">
                  {rs.map((r) => (
                    <div key={r.id} className="group relative flex flex-wrap items-center gap-4 py-3 pl-5 pr-4 text-sm transition-colors hover:bg-brand-50/40">
                      <span className={`absolute inset-y-2 left-0 w-1 rounded-r-full ${FAIXA[r.tipo] || "bg-slate-300"}`} />
                      <div className="w-14 text-base font-bold tabular-nums text-ink">{r.inicio.slice(11, 16)}</div>
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <Avatar nome={r.lead_nome} />
                        <div className="min-w-0">
                          <Link to={`/leads/${r.lead_id}`} className="font-semibold text-ink transition-colors hover:text-brand-700">{r.lead_nome}</Link>
                          <div className="truncate text-xs text-slate-500">{r.curso} · {r.telefone1}</div>
                        </div>
                      </div>
                      <div className="w-44 text-xs">
                        <div className="font-medium text-slate-700">{r.consultora_nome}</div>
                        <div className="text-slate-400">agendou: {r.sdr_nome || "—"}</div>
                      </div>
                      <div className="flex w-48 flex-wrap items-center justify-end gap-1">
                        {r.link && <a href={r.link} target="_blank" className="grid h-7 w-7 place-items-center rounded-lg text-slate-400 opacity-0 transition hover:bg-surface hover:text-brand-600 group-hover:opacity-100" title="Abrir link da reunião"><Video size={15} /></a>}
                        <Badge cor={TIPO_REUNIAO[r.tipo]?.[1]}>{TIPO_REUNIAO[r.tipo]?.[0] || r.tipo}</Badge>
                        {r.confirmado_em && r.tipo === "Vigente" && <Badge cor="green"><CheckCircle2 size={11} />confirmou</Badge>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
