import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api";
import { Cabecalho, useApp } from "../App";
import { brl, Erro, hojeISO, Kpi, n, pct, Spinner } from "../ui";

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

const COR = { entradas: "#6366f1", agendadas: "#0ea5e9", realizadas: "#10b981", noshow: "#ef4444", vendas: "#f59e0b" };

export default function Dashboard() {
  const { meta } = useApp();
  const funilPadrao = meta.funis.find((f) => /p[oó]s/i.test(f.nome) && f.ativo)?.id;
  const [f, setF] = useState({ de: PRESETS[3][1]()[0], ate: hojeISO(), funil_id: funilPadrao ? String(funilPadrao) : "", curso: "", consultora: "", sdr: "" });
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);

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
    { etapa: "Entraram", n: coorte.entradas }, { etapa: "Atendidos", n: coorte.atendidos },
    { etapa: "Agendaram", n: coorte.agendaram }, { etapa: "Compareceram", n: coorte.compareceram }, { etapa: "Compraram", n: coorte.compraram },
  ] : [];

  return (
    <div>
      <Cabecalho titulo="Dashboard comercial" sub="Entradas, contatos, reuniões e vendas no período">
        <div className="flex rounded-lg border border-slate-300 bg-white p-0.5">
          {PRESETS.map(([rot, fn]) => {
            const [de, ate] = fn(); const ativo = f.de === de && f.ate === ate;
            return <button key={rot} onClick={() => setF((x) => ({ ...x, de, ate }))} className={`rounded-md px-2.5 py-1 text-xs font-medium ${ativo ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{rot}</button>;
          })}
        </div>
        <input type="date" className="inp" value={f.de} onChange={(e) => set("de", e.target.value)} />
        <input type="date" className="inp" value={f.ate} onChange={(e) => set("ate", e.target.value)} />
      </Cabecalho>

      <div className="flex flex-wrap gap-2 px-6 pt-4">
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
      </div>

      {erro && <Erro msg={erro} />}
      {carregando && !d ? <Spinner /> : k && (
        <div className={`space-y-5 p-6 ${carregando ? "opacity-60" : ""}`}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
            <Kpi rotulo="Entradas (MQL)" valor={n(k.entradas)} sub="leads novos" dica="Leads registrados na Exact no período" />
            <Kpi rotulo="Abordados" valor={n(k.abordados)} cor="violet" sub="msg ou ligação" dica="Leads que receberam mensagem (humano ou NAT) ou ligação no período" />
            <Kpi rotulo="Atendidos" valor={n(k.atendidos)} cor="blue" sub={k.abordados ? pct(Math.round(1000 * k.atendidos / k.abordados) / 10) + " dos abordados" : ""} dica="Leads que responderam no WhatsApp ou atenderam ligação no período" />
            <Kpi rotulo="Ligações" valor={n(k.ligacoes)} cor="slate" sub={`${n(k.ligacoes_atendidas)} atendidas`} dica="Registradas no CRM + Twilio do Hub" />
            <Kpi rotulo="Reuniões agendadas" valor={n(k.agendadas)} cor="blue" sub={`${n(k.vigentes)} ainda por acontecer`} dica="Reuniões criadas no período (uma por lead)" />
            <Kpi rotulo="Compareceram" valor={n(k.realizadas)} cor="green" sub={`comparecimento ${pct(k.comparecimento)}`} dica="Reuniões realizadas com início no período" />
            <Kpi rotulo="No-show" valor={n(k.noshow)} cor="red" sub={`${n(k.canceladas)} canceladas`} dica="Reuniões que não ocorreram no período" />
            <Kpi rotulo="Contratos" valor={n(k.vendas)} cor="amber" sub={brl(k.valor)} dica={`Ticket médio ${brl(k.ticket)} · conversão reunião→venda ${pct(k.conversao_reuniao)}`} />
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <div className="card p-4 lg:col-span-2">
              <h3 className="mb-3 text-sm font-semibold">Dia a dia</h3>
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={d.dias.map((x: any) => ({ ...x, dia: x.dia.slice(8, 10) + "/" + x.dia.slice(5, 7) }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="dia" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line dataKey="entradas" name="Entradas" stroke={COR.entradas} strokeWidth={2} dot={false} />
                  <Line dataKey="agendadas" name="Agendadas" stroke={COR.agendadas} strokeWidth={2} dot={false} />
                  <Line dataKey="realizadas" name="Compareceram" stroke={COR.realizadas} strokeWidth={2} dot={false} />
                  <Line dataKey="noshow" name="No-show" stroke={COR.noshow} strokeWidth={2} dot={false} />
                  <Line dataKey="vendas" name="Contratos" stroke={COR.vendas} strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="card p-4">
              <h3 className="text-sm font-semibold">Funil de conversão</h3>
              <p className="mb-3 text-xs text-slate-500">Dos leads que entraram no período, até hoje</p>
              <div className="space-y-2">
                {funilCoorte.map((x, i) => {
                  const base = funilCoorte[0].n || 1; const ant = i ? funilCoorte[i - 1].n : 0;
                  return (
                    <div key={x.etapa}>
                      <div className="mb-0.5 flex justify-between text-xs"><span className="font-medium">{x.etapa}</span>
                        <span className="tabular-nums text-slate-500">{n(x.n)} {i > 0 && ant ? <span className="ml-1 text-slate-400">({pct(Math.round(1000 * x.n / ant) / 10)})</span> : null}</span></div>
                      <div className="h-6 rounded bg-slate-100"><div className="h-6 rounded bg-indigo-500" style={{ width: `${Math.max(2, 100 * x.n / base)}%`, opacity: 1 - i * 0.13 }} /></div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Tabela titulo="Consultoras" cols={["Consultora", "Reuniões", "Compareceu", "No-show", "Comparec.", "Contratos", "Conversão", "Valor"]}
              linhas={d.consultoras.map((c: any) => [c.nome, n(c.marcadas), n(c.realizadas), n(c.noshow), pct(c.comparecimento), n(c.vendas), pct(c.conversao), brl(c.valor)])} />
            <Tabela titulo="SDR / pré-vendas" cols={["SDR", "Entradas", "Agendou", "Contratos", "Valor"]}
              linhas={d.sdrs.map((s: any) => [s.nome, n(s.entradas), n(s.agendadas), n(s.vendas), brl(s.valor)])} />
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <div className="card p-4 lg:col-span-2">
              <h3 className="mb-3 text-sm font-semibold">Por curso (leads que entraram no período)</h3>
              <ResponsiveContainer width="100%" height={Math.max(200, d.cursos.length * 26)}>
                <BarChart data={d.cursos.slice(0, 15)} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11 }} stroke="#94a3b8" allowDecimals={false} />
                  <YAxis type="category" dataKey="curso" width={190} tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="entradas" name="Entradas" fill={COR.entradas} radius={[0, 3, 3, 0]} />
                  <Bar dataKey="agendaram" name="Agendaram" fill={COR.agendadas} radius={[0, 3, 3, 0]} />
                  <Bar dataKey="compraram" name="Compraram" fill={COR.vendas} radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-5">
              <div className="card p-4">
                <h3 className="mb-2 text-sm font-semibold">NAT (IA)</h3>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div><div className="text-xl font-bold">{n(k.nat.conversas)}</div><div className="text-xs text-slate-500">qualificações iniciadas</div></div>
                  <div><div className="text-xl font-bold">{n(k.nat.transferidas)}</div><div className="text-xs text-slate-500">passadas para humano</div></div>
                  <div><div className="text-xl font-bold">{n(k.nat.agendou_sozinho)}</div><div className="text-xs text-slate-500">reuniões pela LP/NAT</div></div>
                  <div><div className="text-xl font-bold">{n(k.nat.mensagens)}</div><div className="text-xs text-slate-500">mensagens da IA</div></div>
                </div>
              </div>
              <Tabela titulo="Origem" cols={["Origem", "Entradas", "Compraram"]} linhas={d.origens.map((o: any) => [o.origem, n(o.entradas), n(o.compraram)])} />
            </div>
          </div>

          {d.etapas.length > 0 && (
            <div className="card p-4">
              <h3 className="mb-3 text-sm font-semibold">Onde estão hoje os leads que entraram no período</h3>
              <div className="flex flex-wrap gap-2">
                {d.etapas.map((e: any) => (
                  <div key={e.nome} className={`rounded-lg border px-3 py-2 text-center ${e.tipo === "ganho" ? "border-emerald-200 bg-emerald-50" : e.tipo === "perdido" ? "border-red-200 bg-red-50" : "border-slate-200 bg-slate-50"}`}>
                    <div className="text-lg font-bold tabular-nums">{n(e.n)}</div><div className="text-[11px] text-slate-600">{e.nome.trim()}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <p className="text-xs text-slate-400">Dados da Exact sincronizados a cada 10 min + WhatsApp, ligações e NAT do Hub em tempo real. Passe o mouse sobre um indicador para ver como é calculado.</p>
        </div>
      )}
    </div>
  );
}

function Tabela({ titulo, cols, linhas }: { titulo: string; cols: string[]; linhas: any[][] }) {
  return (
    <div className="card overflow-hidden">
      <h3 className="px-4 pt-4 text-sm font-semibold">{titulo}</h3>
      <div className="overflow-x-auto">
        <table className="mt-2 w-full">
          <thead><tr>{cols.map((c, i) => <th key={c} className={`th ${i ? "text-right" : ""}`}>{c}</th>)}</tr></thead>
          <tbody>
            {linhas.length === 0 && <tr><td className="td text-slate-400" colSpan={cols.length}>Nada no período</td></tr>}
            {linhas.map((l, i) => <tr key={i}>{l.map((v, j) => <td key={j} className={`td ${j ? "text-right tabular-nums" : "font-medium"}`}>{v}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
    </div>
  );
}
