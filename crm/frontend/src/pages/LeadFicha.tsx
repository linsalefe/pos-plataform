import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { useApp } from "../App";
import { Badge, brl, desde, dt, Erro, Modal, Spinner, tel, TIPO_REUNIAO } from "../ui";

const RES: Record<string, [string, string]> = { atendeu: ["Atendeu", "green"], nao_atendeu: ["Não atendeu", "amber"], caixa_postal: ["Caixa postal", "slate"], numero_invalido: ["Número inválido", "red"] };
const TIPO_AT: Record<string, string> = { ligacao: "📞 Ligação", whatsapp: "💬 WhatsApp", email: "✉️ E-mail", nota: "📝 Nota" };

export default function LeadFicha() {
  const { id } = useParams();
  const { meta, usuario } = useApp();
  const nav = useNavigate();
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [aba, setAba] = useState("linha");
  const [modal, setModal] = useState<"" | "atividade" | "tarefa" | "etapa">("");

  const carregar = () => api(`/leads/${id}`).then(setD).catch((e) => setErro(e.message));
  useEffect(() => { setD(null); carregar(); }, [id]);
  if (erro) return <Erro msg={erro} />;
  if (!d) return <Spinner />;
  const l = d.lead;
  const fone = tel(l.telefone1);
  const funil = meta.funis.find((f) => f.id === l.funil_id);
  const etapasFunil = meta.etapas.filter((e) => e.funil_id === l.funil_id && e.ativo);

  const patch = (body: any) => api(`/leads/${id}`, { method: "PATCH", body }).then(carregar);

  // linha do tempo: tudo junto, mais recente primeiro
  const linha = [
    ...d.atividades.map((a: any) => ({ em: a.criado_em, tipo: "atividade", a })),
    ...d.historico.map((h: any) => ({ em: h.em, tipo: "etapa", h })),
    ...d.reunioes.map((r: any) => ({ em: r.criada_em, tipo: "reuniao", r })),
    ...d.vendas.map((v: any) => ({ em: v.data, tipo: "venda", v })),
    ...d.ligacoes.map((c: any) => ({ em: c.em, tipo: "twilio", c })),
  ].sort((a, b) => (b.em || "").localeCompare(a.em || ""));

  return (
    <div>
      <div className="border-b border-slate-200 bg-white px-6 py-4">
        <button className="mb-2 text-xs text-slate-500 hover:text-indigo-600" onClick={() => nav(-1)}>‹ Voltar</button>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold">{l.nome}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <span>{l.curso}</span><span className="text-slate-300">•</span>
              <Badge cor="indigo">{funil?.nome.trim()} › {l.etapa?.trim()}</Badge>
              <span className="text-xs text-slate-400">há {desde(l.etapa_desde || l.registrado_em)} na etapa</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {fone && <a className="btn-s" href={`tel:+${fone.startsWith("55") ? fone : "55" + fone}`}>📞 Ligar</a>}
            {fone && <a className="btn-s" target="_blank" href={`https://wa.me/${fone.startsWith("55") ? fone : "55" + fone}`}>💬 WhatsApp</a>}
            <button className="btn-p" onClick={() => setModal("atividade")}>+ Registrar contato</button>
            <button className="btn-s" onClick={() => setModal("tarefa")}>+ Tarefa</button>
            {l.modo === "nativo" && <button className="btn-s" onClick={() => setModal("etapa")}>Mover etapa</button>}
            {l.link_publico && <a className="btn-s" target="_blank" href={l.link_publico}>Abrir na Exact ↗</a>}
          </div>
        </div>
      </div>

      <div className="grid gap-5 p-6 lg:grid-cols-3">
        <div className="space-y-5">
          <div className="card p-4 text-sm">
            <h3 className="mb-3 font-semibold">Dados</h3>
            <Campo r="Telefone" v={[l.telefone1, l.telefone2].filter(Boolean).join(" / ")} />
            <Campo r="E-mail" v={l.email} />
            <Campo r="Cidade" v={[l.cidade, l.estado].filter(Boolean).join(" / ")} />
            <Campo r="Origem" v={[l.origem, l.sub_origem].filter(Boolean).join(" › ")} />
            <Campo r="SDR (Exact)" v={l.sdr_nome} />
            <Campo r="Entrou em" v={dt(l.registrado_em)} />
            <Campo r="ID Exact" v={l.id} />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <label className="text-xs text-slate-500">Responsável no CRM
                <select className="inp mt-1 w-full" value={l.responsavel_user_id || ""} onChange={(e) => patch({ responsavel_user_id: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">—</option>{meta.usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
                </select></label>
              <label className="text-xs text-slate-500">Valor previsto
                <input className="inp mt-1 w-full" type="number" defaultValue={l.valor_previsto || ""} onBlur={(e) => patch({ valor_previsto: e.target.value ? Number(e.target.value) : null })} /></label>
            </div>
          </div>

          {d.nat && (
            <div className="card p-4 text-sm">
              <h3 className="mb-3 font-semibold">Qualificação da NAT (IA)</h3>
              <Campo r="Etapa" v={d.nat.etapa} />
              <Campo r="Formação" v={d.nat.formacao} />
              <Campo r="Conclusão" v={d.nat.ano_conclusao} />
              <Campo r="Atuação" v={d.nat.atuacao} />
              <Campo r="Motivação" v={d.nat.motivacao} />
              <Campo r="Investimento" v={d.nat.faixa_investimento} />
              {d.nat.transferido_em && <Campo r="Passou p/ humano" v={`${dt(d.nat.transferido_em)} · ${d.nat.transferido_motivo || ""}`} />}
            </div>
          )}

          <div className="card p-4 text-sm">
            <div className="mb-3 flex items-center justify-between"><h3 className="font-semibold">Tarefas</h3><button className="text-xs text-indigo-600" onClick={() => setModal("tarefa")}>+ nova</button></div>
            {d.tarefas.length === 0 && <div className="text-slate-400">Nenhuma</div>}
            {d.tarefas.map((t: any) => <TarefaLinha key={t.id} t={t} onMudou={carregar} />)}
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="mb-3 flex gap-1 border-b border-slate-200">
            {[["linha", "Linha do tempo"], ["whats", `WhatsApp (${d.mensagens.length})`], ["reunioes", `Reuniões (${d.reunioes.length})`], ["exact", "Exact"]].map(([k, r]) => (
              <button key={k} onClick={() => setAba(k)} className={`-mb-px border-b-2 px-3 py-2 text-sm ${aba === k ? "border-indigo-600 font-medium text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}>{r}</button>
            ))}
          </div>

          {aba === "linha" && (
            <div className="space-y-2">
              {linha.length === 0 && <div className="text-sm text-slate-400">Sem eventos ainda</div>}
              {linha.map((x: any, i) => (
                <div key={i} className="card flex gap-3 p-3 text-sm">
                  <div className="w-28 shrink-0 text-xs text-slate-400">{dt(x.em)}</div>
                  <div className="min-w-0 flex-1">
                    {x.tipo === "atividade" && <>
                      <div className="flex items-center gap-2"><b>{TIPO_AT[x.a.tipo]}</b>{x.a.resultado && <Badge cor={RES[x.a.resultado]?.[1]}>{RES[x.a.resultado]?.[0]}</Badge>}<span className="text-xs text-slate-400">por {x.a.usuario_nome}</span>{x.a.exact_timeline && <Badge>na Exact</Badge>}</div>
                      {x.a.descricao && <div className="mt-1 whitespace-pre-wrap text-slate-600">{x.a.descricao}</div>}
                    </>}
                    {x.tipo === "etapa" && <div>🔀 {x.h.de ? <>{x.h.de.trim()} → </> : "Entrou em "}<b>{x.h.para?.trim()}</b> {x.h.descarte && <Badge cor="red">descarte</Badge>} <span className="text-xs text-slate-400">{x.h.origem === "crm" ? `no CRM por ${x.h.usuario || ""}` : "na Exact"}</span></div>}
                    {x.tipo === "reuniao" && <div>📅 Reunião marcada para <b>{dt(x.r.inicio)}</b> com {x.r.consultora_nome || "—"} <Badge cor={TIPO_REUNIAO[x.r.tipo]?.[1]}>{TIPO_REUNIAO[x.r.tipo]?.[0] || x.r.tipo}</Badge> <span className="text-xs text-slate-400">por {x.r.sdr_nome || "—"}</span></div>}
                    {x.tipo === "venda" && <div>🏆 <b>Venda</b> {brl(x.v.valor)} · {x.v.consultora_nome}</div>}
                    {x.tipo === "twilio" && <div>📞 Ligação pelo Hub ({x.c.user_name || "—"}) <Badge cor={x.c.status === "completed" ? "green" : "amber"}>{x.c.status === "completed" ? `${x.c.duration || 0}s` : x.c.status}</Badge></div>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {aba === "whats" && (
            <div className="card max-h-[70vh] space-y-2 overflow-y-auto bg-slate-50 p-4">
              {d.hub_url && <a className="mb-2 block text-xs text-indigo-600" target="_blank" href={d.hub_url}>Responder pelo Hub ↗</a>}
              {d.mensagens.length === 0 && <div className="text-sm text-slate-400">Nenhuma conversa no Hub com este telefone</div>}
              {[...d.mensagens].reverse().map((m: any) => (
                <div key={m.id} className={`flex ${m.direction === "outbound" ? "justify-end" : ""}`}>
                  <div className={`max-w-[75%] rounded-xl px-3 py-2 text-sm ${m.direction === "outbound" ? (m.sent_by_ai ? "bg-violet-100" : "bg-emerald-100") : "bg-white border border-slate-200"}`}>
                    <div className="whitespace-pre-wrap break-words">{m.content || `[${m.message_type}]`}</div>
                    <div className="mt-1 text-right text-[10px] text-slate-500">{m.direction === "outbound" ? (m.sent_by_ai ? "NAT · " : (m.enviado_por ? m.enviado_por + " · " : "")) : ""}{dt(m.timestamp)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {aba === "reunioes" && (
            <div className="card overflow-x-auto">
              <table className="w-full"><thead><tr>{["Quando", "Status", "Consultora", "Agendou", "Criada"].map((c) => <th key={c} className="th">{c}</th>)}</tr></thead>
                <tbody>{d.reunioes.map((r: any) => (
                  <tr key={r.id}><td className="td">{dt(r.inicio)}</td><td className="td"><Badge cor={TIPO_REUNIAO[r.tipo]?.[1]}>{TIPO_REUNIAO[r.tipo]?.[0] || r.tipo}</Badge></td>
                    <td className="td">{r.consultora_nome}</td><td className="td">{r.sdr_nome}</td><td className="td">{dt(r.criada_em)}</td></tr>
                ))}{d.reunioes.length === 0 && <tr><td className="td text-slate-400" colSpan={5}>Nenhuma reunião</td></tr>}</tbody></table>
            </div>
          )}

          {aba === "exact" && (
            <div className="card p-4 text-sm">
              {Object.keys(l.exact || {}).length === 0 ? <div className="text-slate-400">Sem campos extras</div> :
                <pre className="overflow-x-auto whitespace-pre-wrap text-xs text-slate-600">{JSON.stringify(l.exact, null, 2)}</pre>}
            </div>
          )}
        </div>
      </div>

      {modal === "atividade" && <NovaAtividade id={l.id} onClose={() => setModal("")} onOk={() => { setModal(""); carregar(); }} />}
      {modal === "tarefa" && <NovaTarefa leadId={l.id} onClose={() => setModal("")} onOk={() => { setModal(""); carregar(); }} usuarioId={usuario.id} />}
      {modal === "etapa" && (
        <Modal titulo="Mover para etapa" onClose={() => setModal("")}>
          <div className="space-y-1">{etapasFunil.map((e) => (
            <button key={e.id} disabled={e.nome.trim() === l.etapa?.trim()} className="btn-s w-full justify-start"
              onClick={() => api(`/leads/${l.id}/etapa`, { method: "POST", body: { etapa: e.nome } }).then(() => { setModal(""); carregar(); }).catch((x) => alert(x.message))}>{e.nome.trim()}</button>
          ))}</div>
        </Modal>
      )}
    </div>
  );
}

function Campo({ r, v }: { r: string; v: any }) {
  return <div className="flex justify-between gap-3 border-b border-slate-100 py-1.5 last:border-0"><span className="text-slate-500">{r}</span><span className="text-right font-medium">{v || "—"}</span></div>;
}

export function TarefaLinha({ t, onMudou, mostrarLead }: { t: any; onMudou: () => void; mostrarLead?: boolean }) {
  const atrasada = t.status === "aberta" && t.vence_em && new Date(t.vence_em) < new Date();
  const alternar = () => api(`/tarefas/${t.id}`, { method: "PATCH", body: { status: t.status === "aberta" ? "concluida" : "aberta" } }).then(onMudou).catch((e) => alert(e.message));
  return (
    <div className="flex items-start gap-2 border-b border-slate-100 py-2 last:border-0">
      <input type="checkbox" className="mt-1" checked={t.status === "concluida"} disabled={t.origem === "exact"} onChange={alternar} title={t.origem === "exact" ? "Tarefa da Exact: conclua lá" : ""} />
      <div className="min-w-0 flex-1">
        <div className={`text-sm ${t.status === "concluida" ? "text-slate-400 line-through" : ""}`}>{t.titulo} {t.origem === "exact" && <Badge>Exact</Badge>}</div>
        <div className={`text-xs ${atrasada ? "font-medium text-red-600" : "text-slate-500"}`}>
          {t.vence_em ? dt(t.vence_em) : "sem prazo"}{t.responsavel ? ` · ${t.responsavel}` : ""}
          {mostrarLead && t.lead_id && <> · <Link className="text-indigo-600" to={`/leads/${t.lead_id}`}>{t.lead_nome || `lead ${t.lead_id}`}</Link></>}
        </div>
      </div>
    </div>
  );
}

function NovaAtividade({ id, onClose, onOk }: { id: number; onClose: () => void; onOk: () => void }) {
  const [tipo, setTipo] = useState("ligacao");
  const [resultado, setResultado] = useState("atendeu");
  const [descricao, setDescricao] = useState("");
  const [exact, setExact] = useState(true);
  const [indo, setIndo] = useState(false);
  const salvar = async () => {
    setIndo(true);
    try { await api(`/leads/${id}/atividades`, { method: "POST", body: { tipo, resultado: tipo === "ligacao" ? resultado : null, descricao, enviar_exact: exact } }); onOk(); }
    catch (e: any) { alert(e.message); setIndo(false); }
  };
  return (
    <Modal titulo="Registrar contato" onClose={onClose}>
      <div className="mb-3 grid grid-cols-4 gap-1">{Object.entries(TIPO_AT).map(([k, r]) => (
        <button key={k} onClick={() => setTipo(k)} className={`rounded-lg border px-2 py-2 text-xs ${tipo === k ? "border-indigo-500 bg-indigo-50 font-medium" : "border-slate-200"}`}>{r}</button>
      ))}</div>
      {tipo === "ligacao" && <div className="mb-3 grid grid-cols-2 gap-1">{Object.entries(RES).map(([k, [r]]) => (
        <button key={k} onClick={() => setResultado(k)} className={`rounded-lg border px-2 py-1.5 text-xs ${resultado === k ? "border-indigo-500 bg-indigo-50 font-medium" : "border-slate-200"}`}>{r}</button>
      ))}</div>}
      <textarea className="inp mb-3 h-24 w-full" placeholder="O que foi conversado? (opcional)" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      <label className="mb-4 flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={exact} onChange={(e) => setExact(e.target.checked)} />Registrar também na timeline da Exact</label>
      <div className="flex justify-end gap-2"><button className="btn-s" onClick={onClose}>Cancelar</button><button className="btn-p" disabled={indo} onClick={salvar}>Salvar</button></div>
    </Modal>
  );
}

export function NovaTarefa({ leadId, onClose, onOk, usuarioId }: { leadId?: number; onClose: () => void; onOk: () => void; usuarioId: number }) {
  const { meta } = useApp();
  const amanha = new Date(Date.now() + 864e5); amanha.setHours(10, 0, 0, 0);
  const pad = (x: number) => String(x).padStart(2, "0");
  const [titulo, setTitulo] = useState("Retornar contato");
  const [vence, setVence] = useState(`${amanha.getFullYear()}-${pad(amanha.getMonth() + 1)}-${pad(amanha.getDate())}T10:00`);
  const [resp, setResp] = useState(String(usuarioId));
  const [descricao, setDescricao] = useState("");
  const salvar = () => api("/tarefas", { method: "POST", body: { lead_id: leadId, titulo, descricao, vence_em: vence || null, responsavel_user_id: Number(resp) } }).then(onOk).catch((e) => alert(e.message));
  return (
    <Modal titulo="Nova tarefa" onClose={onClose}>
      <input className="inp mb-2 w-full" value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Título" />
      <div className="mb-2 grid grid-cols-2 gap-2">
        <input className="inp" type="datetime-local" value={vence} onChange={(e) => setVence(e.target.value)} />
        <select className="inp" value={resp} onChange={(e) => setResp(e.target.value)}>{meta.usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select>
      </div>
      <textarea className="inp mb-4 h-20 w-full" placeholder="Detalhes (opcional)" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      <div className="flex justify-end gap-2"><button className="btn-s" onClick={onClose}>Cancelar</button><button className="btn-p" disabled={!titulo} onClick={salvar}>Criar</button></div>
    </Modal>
  );
}
