import { ReactNode, useEffect, useMemo, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Bot, CalendarCheck, CalendarPlus, Filter, Handshake, Inbox, LayoutDashboard, MessageSquareReply, Phone, Send, Sparkles, UserX } from "../icons";
import { api } from "../api";
import { Cabecalho, useApp } from "../App";
import { Avatar, brl, Conta, Erro, Esqueleto, hojeISO, Kpi, n, pct } from "../ui";

const PRESETS: [string, () => [string, string]][] = [
  ["Hoje", () => [hojeISO(), hojeISO()]],
  ["Ontem", () => [hojeISO(-1), hojeISO(-1)]],
  ["7 dias", () => [hojeISO(-6), hojeISO()]],
  ["Este mês", () => [hojeISO().slice(0, 8) + "01", hojeISO()]],
  ["Mês passado", () => {
    const d = new Date(); const ini = new Date(d.getFullYear(), d.getMonth() - 1, 1); const fim = new Date(d.getFullYear(), d.getMonth(), 0);
    const f = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
    return [f(ini), f(fim)];
  }],
  ["30 dias", () => [hojeISO(-29), hojeISO()]],
];

const SERIES = [
  { k: "entradas", rot: "Entradas", cor: "#2e70a0" },
  { k: "agendadas", rot: "Agendadas", cor: "#38bdf8" },
  { k: "realizadas", rot: "Compareceram", cor: "#10b981" },
  { k: "noshow", rot: "No-show", cor: "#ef4444" },
  { k: "vendas", rot: "Contratos", cor: "#ff751f" },
];

function Dica({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="animate-fade rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lift">
      <div className="mb-1 font-semibold text-ink">{label}</div>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="flex items-center justify-between gap-6">
          <span className="flex items-center gap-1.5 text-slate-600"><span className="h-2 w-2 rounded-full" style={{ background: p.color || p.fill }} />{p.name}</span>
          <b className="tabular-nums">{n(p.value)}</b>
        </div>
      ))}
    </div>
  );
}

function Painel({ titulo, sub, children, className = "", acao }: { titulo: string; sub?: string; children: ReactNode; className?: string; acao?: ReactNode }) {
  return (
    <div className={`card p-5 ${className}`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div><h3 className="text-sm font-semibold text-ink">{titulo}</h3>{sub && <p className="text-xs text-slate-500">{sub}</p>}</div>{acao}
      </div>
      {children}
    </div>
  );
}

export default function Dashboard() {
  const { meta, usuario } = useApp();
  const funilPadrao = meta.funis.find((f) => /p[oó]s/i.test(f.nome) && f.ativo)?.id;
  const [f, setF] = useState({ de: PRESETS[3][1]()[0], ate: hojeISO(), funil_id: funilPadrao ? String(funilPadrao) : "", curso: "", consultora: "", sdr: "" });
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [ocultas, setOcultas] = useState<string[]>([]);

  useEffect(() => {
    setCarregando(true); setErro("");
    api("/dash", { params: f }).then(setD).catch((e) => setErro(e.message)).finally(() => setCarregando(false));
  }, [f]);

  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));
  const consultoras = meta.vendedores.filter((v) => v.ativo && v.papel !== "sdr");
  const sdrs = useMemo(() => Array.from(new Set((d?.sdrs || []).map((s: any) => s.nome))), [d]);
  const k = d?.kpis;
  const coorte = d?.coorte;
  const funilCoorte = coorte ? [
    { etapa: "Entraram", n: coorte.entradas, cor: "#2e70a0" },
    { etapa: "Atendidos", n: coorte.atendidos, cor: "#4f8fbb" },
    { etapa: "Agendaram", n: coorte.agendaram, cor: "#38bdf8" },
    { etapa: "Compareceram", n: coorte.compareceram, cor: "#10b981" },
    { etapa: "Compraram", n: coorte.compraram, cor: "#ff751f" },
  ] : [];
  const escuro = document.documentElement.dataset.tema === "escuro";
  const g = { grade: escuro ? "#1f2a3d" : "#e8eaee", eixo: escuro ? "#7a8599" : "#94a3b8", rot: escuro ? "#b4bccb" : "#475569", cursor: escuro ? "#182132" : "#f1f2f4", borda: escuro ? "#111827" : "#fff" };
  const hora = new Date().getHours();
  const saud = hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";

  return (
    <div className="pb-10">
      <Cabecalho titulo={`${saud}, ${usuario.nome.split(" ")[0]}`} sub="Entradas, contatos, reuniões e contratos do período" icone={<LayoutDashboard size={20} />}>
        <div className="flex max-w-full overflow-x-auto rounded-full bg-slate-100 p-0.5">
          {PRESETS.map(([rot, fn]) => {
            const [de, ate] = fn(); const ativo = f.de === de && f.ate === ate;
            return <button key={rot} onClick={() => setF((x) => ({ ...x, de, ate }))} className={`chip ${ativo ? "chip-on" : ""}`}>{rot}</button>;
          })}
        </div>
        <input type="date" className="inp" value={f.de} onChange={(e) => set("de", e.target.value)} />
        <input type="date" className="inp" value={f.ate} onChange={(e) => set("ate", e.target.value)} />
      </Cabecalho>

      <div className="flex flex-wrap items-center gap-2 px-6 pt-3 lg:px-8">
        <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400"><Filter size={13} />Filtros</span>
        <select className="inp" value={f.funil_id} onChange={(e) => set("funil_id", e.target.value)}>
          <option value="">Todos os funis</option>
          {meta.funis.filter((x) => x.ativo).map((x) => <option key={x.id} value={x.id}>{x.nome.trim()}</option>)}
        </select>
        <select className="inp max-w-56" value={f.curso} onChange={(e) => set("curso", e.target.value)}>
          <option value="">Todos os cursos</option>
          {meta.cursos.map((c) => <option key={c.sub_origem} value={c.sub_origem}>{c.nome} ({c.n})</option>)}
        </select>
        <select className="inp" value={f.consultora} onChange={(e) => set("consultora", e.target.value)}>
          <option value="">Todas as consultoras</option>
          {consultoras.map((c) => <option key={c.id} value={c.email}>{c.nome}</option>)}
        </select>
        <select className="inp" value={f.sdr} onChange={(e) => set("sdr", e.target.value)}>
          <option value="">Todos os SDRs</option>
          {sdrs.map((s: any) => <option key={s} value={s}>{s}</option>)}
        </select>
        {carregando && d && <span className="ml-1 h-4 w-4 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />}
      </div>

      {erro && <Erro msg={erro} />}
      {carregando && !d ? <Esqueleto kpis linhas={3} /> : k && (
        <div className={`space-y-5 px-6 pt-5 transition-opacity duration-300 lg:px-8 ${carregando ? "opacity-50" : ""}`}>
          <div className="stagger grid grid-cols-2 gap-3 md:grid-cols-4 min-[1800px]:grid-cols-8">
            <Kpi rotulo="Entradas (MQL)" valor={k.entradas} sub="leads novos" icone={<Inbox size={17} weight="duotone" />} dica="Leads registrados na Exact no período" />
            <Kpi rotulo="Abordados" valor={k.abordados} cor="violet" sub="msg ou ligação" icone={<Send size={17} weight="duotone" />} dica="Leads que receberam mensagem (humano ou NAT) ou ligação no período" />
            <Kpi rotulo="Atendidos" valor={k.atendidos} cor="blue" icone={<MessageSquareReply size={17} weight="duotone" />} sub={k.abordados ? pct(Math.round(1000 * k.atendidos / k.abordados) / 10) + " dos abordados" : ""} dica="Leads que responderam no WhatsApp ou atenderam ligação no período" />
            <Kpi rotulo="Ligações" valor={k.ligacoes} cor="slate" icone={<Phone size={17} weight="duotone" />} sub={`${n(k.ligacoes_atendidas)} atendidas`} dica="Registradas no CRM + Twilio do Hub" />
            <Kpi rotulo="Agendadas" valor={k.agendadas} cor="blue" icone={<CalendarPlus size={17} weight="duotone" />} sub={`${n(k.vigentes)} por acontecer`} dica="Reuniões criadas no período (uma por lead)" />
            <Kpi rotulo="Compareceram" valor={k.realizadas} cor="green" icone={<CalendarCheck size={17} weight="duotone" />} sub={`comparecimento ${pct(k.comparecimento)}`} dica="Reuniões realizadas com início no período" />
            <Kpi rotulo="No-show" valor={k.noshow} cor="red" icone={<UserX size={17} weight="duotone" />} sub={`${n(k.canceladas)} canceladas`} dica="Reuniões que não ocorreram no período" />
            <Kpi rotulo="Contratos" valor={k.vendas} destaque icone={<Handshake size={17} weight="duotone" />} sub={brl(k.valor)} dica={`Ticket médio ${brl(k.ticket)} · conversão reunião→venda ${pct(k.conversao_reuniao)}`} />
          </div>

          <div className="stagger grid gap-5 lg:grid-cols-3">
            <Painel titulo="Dia a dia" sub="Clique na legenda para esconder uma linha" className="lg:col-span-2"
              acao={<div className="flex flex-wrap justify-end gap-1">{SERIES.map((s) => {
                const off = ocultas.includes(s.k);
                return <button key={s.k} onClick={() => setOcultas((o) => off ? o.filter((x) => x !== s.k) : [...o, s.k])}
                  className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium transition ${off ? "text-slate-300" : "bg-slate-50 text-slate-600 hover:bg-slate-100"}`}>
                  <span className="h-2 w-2 rounded-full transition" style={{ background: off ? "#cbd5e1" : s.cor }} />{s.rot}</button>;
              })}</div>}>
              <ResponsiveContainer width="100%" height={270}>
                <AreaChart data={d.dias.map((x: any) => ({ ...x, dia: x.dia.slice(8, 10) + "/" + x.dia.slice(5, 7) }))} margin={{ left: -18, right: 4, top: 4 }}>
                  <defs>{SERIES.map((s) => (
                    <linearGradient key={s.k} id={`g-${s.k}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={s.cor} stopOpacity={escuro ? 0.22 : 0.16} /><stop offset="100%" stopColor={s.cor} stopOpacity={0} />
                    </linearGradient>
                  ))}</defs>
                  <CartesianGrid strokeDasharray="3 6" stroke={g.grade} vertical={false} />
                  <XAxis dataKey="dia" tick={{ fontSize: 11, fill: g.eixo }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: g.eixo }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip content={<Dica />} cursor={{ stroke: g.eixo, strokeDasharray: "4 4" }} />
                  {SERIES.filter((s) => !ocultas.includes(s.k)).map((s) => (
                    <Area key={s.k} type="monotone" dataKey={s.k} name={s.rot} stroke={s.cor} strokeWidth={2} fill={`url(#g-${s.k})`}
                      dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: g.borda }} animationDuration={900} />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
            </Painel>

            <Painel titulo="Funil de conversão" sub="Dos leads que entraram no período, até hoje">
              <div className="space-y-3.5">
                {funilCoorte.map((x, i) => {
                  const base = funilCoorte[0].n || 1; const ant = i ? funilCoorte[i - 1].n : 0;
                  return (
                    <div key={x.etapa}>
                      <div className="mb-1 flex items-baseline justify-between text-xs">
                        <span className="font-medium text-slate-600">{x.etapa}</span>
                        <span className="tabular-nums">
                          <b className="text-sm text-ink"><Conta valor={x.n} /></b>
                          {i > 0 && ant ? <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">{pct(Math.round(1000 * x.n / ant) / 10)}</span> : null}
                        </span>
                      </div>
                      <div className="h-6 overflow-hidden rounded-md bg-slate-100">
                        <div className="bar-grow h-full rounded-md" style={{ background: x.cor, width: `${Math.max(2, 100 * x.n / base)}%`, animationDelay: `${0.15 + i * 0.1}s` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Painel>
          </div>

          <div className="stagger grid gap-5 lg:grid-cols-2">
            <Tabela titulo="Consultoras" sub="Reuniões com início no período" cols={["Consultora", "Reuniões", "Compareceu", "No-show", "Comparec.", "Contratos", "Conversão", "Valor"]}
              linhas={d.consultoras.map((c: any) => [c.nome, n(c.marcadas), n(c.realizadas), n(c.noshow), pct(c.comparecimento), n(c.vendas), pct(c.conversao), brl(c.valor)])} />
            <Tabela titulo="SDR / pré-vendas" sub="Leads que entraram no período" cols={["SDR", "Entradas", "Agendou", "Contratos", "Valor"]}
              linhas={d.sdrs.map((s: any) => [s.nome, n(s.entradas), n(s.agendadas), n(s.vendas), brl(s.valor)])} />
          </div>

          <div className="stagger grid gap-5 lg:grid-cols-3">
            <Painel titulo="Por curso" sub="Leads que entraram no período" className="lg:col-span-2">
              <ResponsiveContainer width="100%" height={Math.max(220, Math.min(15, d.cursos.length) * 30)}>
                <BarChart data={d.cursos.slice(0, 15)} layout="vertical" margin={{ left: 0, right: 8 }} barGap={2}>
                  <CartesianGrid strokeDasharray="3 6" stroke={g.grade} horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: g.eixo }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <YAxis type="category" dataKey="curso" width={190} tick={{ fontSize: 11, fill: g.rot }} axisLine={false} tickLine={false} />
                  <Tooltip content={<Dica />} cursor={{ fill: g.cursor }} />
                  <Bar dataKey="entradas" name="Entradas" fill="#2e70a0" radius={[0, 4, 4, 0]} animationDuration={900} />
                  <Bar dataKey="agendaram" name="Agendaram" fill="#38bdf8" radius={[0, 4, 4, 0]} animationDuration={900} />
                  <Bar dataKey="compraram" name="Compraram" fill="#ff751f" radius={[0, 4, 4, 0]} animationDuration={900} />
                </BarChart>
              </ResponsiveContainer>
            </Painel>
            <div className="space-y-5">
              <div className="card p-5">
                <div className="flex items-center gap-2.5">
                  <span className="ico h-8 w-8 bg-violet-50 text-violet-700"><Bot size={17} weight="duotone" /></span>
                  <div><h3 className="text-sm font-semibold text-ink">NAT</h3><p className="text-[11px] text-slate-500">assistente de IA</p></div>
                  <Sparkles size={15} weight="fill" className="ml-auto text-violet-700" />
                </div>
                <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
                  {[[k.nat.conversas, "qualificações iniciadas"], [k.nat.transferidas, "passadas para humano"], [k.nat.agendou_sozinho, "reuniões pela LP/NAT"], [k.nat.mensagens, "mensagens da IA"]].map(([v, r]) => (
                    <div key={r} className="bg-surface p-3">
                      <div className="font-display text-xl font-semibold tabular-nums text-ink"><Conta valor={v} /></div><div className="text-[11px] leading-tight text-slate-500">{r}</div>
                    </div>
                  ))}
                </div>
              </div>
              <Tabela titulo="Origem" cols={["Origem", "Entradas", "Compraram"]} linhas={d.origens.map((o: any) => [o.origem, n(o.entradas), n(o.compraram)])} semAvatar />
            </div>
          </div>

          {d.etapas.length > 0 && (
            <Painel titulo="Onde estão hoje os leads que entraram no período">
              <div className="stagger flex flex-wrap gap-2">
                {d.etapas.map((e: any) => (
                  <div key={e.nome} className={`min-w-24 rounded-lg border px-3 py-2.5 text-center ${e.tipo === "ganho" ? "border-emerald-500/30 bg-emerald-50" : e.tipo === "perdido" ? "border-red-500/20 bg-red-50" : "border-line bg-slate-50"}`}>
                    <div className="font-display text-xl font-semibold tabular-nums text-ink"><Conta valor={e.n} /></div><div className="text-[11px] text-slate-600">{e.nome.trim()}</div>
                  </div>
                ))}
              </div>
            </Painel>
          )}
          <p className="text-xs text-slate-400">Dados da Exact sincronizados a cada 10 min + WhatsApp, ligações e NAT do Hub em tempo real. Passe o mouse sobre um indicador para ver como é calculado.</p>
        </div>
      )}
    </div>
  );
}

function Tabela({ titulo, sub, cols, linhas, semAvatar }: { titulo: string; sub?: string; cols: string[]; linhas: any[][]; semAvatar?: boolean }) {
  return (
    <div className="card overflow-hidden">
      <div className="px-5 pb-3 pt-5"><h3 className="text-sm font-semibold text-ink">{titulo}</h3>{sub && <p className="text-xs text-slate-500">{sub}</p>}</div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead><tr>{cols.map((c, i) => <th key={c} className={`th ${i ? "text-right" : ""}`}>{c}</th>)}</tr></thead>
          <tbody>
            {linhas.length === 0 && <tr><td className="td py-6 text-center text-slate-400" colSpan={cols.length}>Nada no período</td></tr>}
            {linhas.map((l, i) => (
              <tr key={i} className="hover:bg-slate-50">
                {l.map((v, j) => <td key={j} className={`td ${j ? "text-right tabular-nums text-slate-600" : "font-medium"}`}>
                  {j === 0 && !semAvatar ? <span className="flex items-center gap-2 whitespace-nowrap"><Avatar nome={v} tam={7} />{v}</span> : v}
                </td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
