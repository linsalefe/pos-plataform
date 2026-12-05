import { ReactNode, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRightLeft, Bot, CalendarDays, Clock, ExternalLink, FileText, Globe, ListPlus, Mail, MessageCircle, Phone, PhoneCall, Plus, StickyNote, Trophy } from "lucide-react";
import { api } from "../api";
import { useApp } from "../App";
import { Avatar, Badge, brl, desde, dt, Erro, Modal, tel, TIPO_REUNIAO, Vazio } from "../ui";
import { ConfirmarEtapa, etapasDoFunil } from "../components/MoverEtapa";

const RES: Record<string, [string, string]> = { atendeu: ["Atendeu", "green"], nao_atendeu: ["Não atendeu", "amber"], caixa_postal: ["Caixa postal", "slate"], numero_invalido: ["Número inválido", "red"] };
const TIPO_AT: Record<string, [string, any]> = { ligacao: ["Ligação", Phone], whatsapp: ["WhatsApp", MessageCircle], email: ["E-mail", Mail], nota: ["Nota", StickyNote] };

const PONTO: Record<string, [any, string]> = {
  atividade: [PhoneCall, "bg-brand-100 text-brand-700"],
  etapa: [ArrowRightLeft, "bg-slate-100 text-slate-600"],
  reuniao: [CalendarDays, "bg-sky-100 text-sky-700"],
  venda: [Trophy, "bg-accent-100 text-accent-600"],
  twilio: [Phone, "bg-violet-100 text-violet-700"],
  entrada: [Globe, "bg-accent-100 text-accent-600"],
};

export default function LeadFicha() {
  const { id } = useParams();
  const { meta, usuario } = useApp();
  const nav = useNavigate();
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [aba, setAba] = useState("linha");
  const [modal, setModal] = useState<"" | "atividade" | "tarefa" | "etapa">("");
  const [confirmar, setConfirmar] = useState<{ nome: string; tipo: string } | null>(null);
  const [funilAlvo, setFunilAlvo] = useState<number | null>(null);

  const carregar = () => api(`/leads/${id}`).then(setD).catch((e) => setErro(e.message));
  useEffect(() => { setD(null); carregar(); }, [id]);
  if (erro) return <Erro msg={erro} />;
  if (!d) return (
    <div className="space-y-5 p-6 lg:p-8">
      <div className="skeleton h-40" />
      <div className="grid gap-5 lg:grid-cols-3"><div className="skeleton h-96" /><div className="skeleton h-96 lg:col-span-2" /></div>
    </div>
  );
  const l = d.lead;
  const fone = tel(l.telefone1);
  const fone55 = fone.startsWith("55") ? fone : "55" + fone;
  const funil = meta.funis.find((f) => f.id === l.funil_id);
  const etapasFunil = etapasDoFunil(meta, l.funil_id);
  const alvo = funilAlvo ?? l.funil_id;
  const etapasAlvo = etapasDoFunil(meta, alvo);
  const moverPara = (etapa: string, extra: any = {}) => api(`/leads/${l.id}/etapa`, { method: "POST", body: { etapa, funil_id: alvo, ...extra } }).then(() => { setModal(""); setConfirmar(null); setFunilAlvo(null); carregar(); }).catch((x) => alert(x.message));
  const difExact = l.etapa_exact && l.etapa_exact.trim() !== (l.etapa || "").trim();
  const idxEtapa = etapasFunil.findIndex((e) => e.nome.trim() === l.etapa?.trim());

  const patch = (body: any) => api(`/leads/${id}`, { method: "PATCH", body }).then(carregar);

  const linha = [
    ...d.atividades.map((a: any) => ({ em: a.criado_em, tipo: a.tipo === "entrada" ? "entrada" : "atividade", a })),
    ...d.historico.map((h: any) => ({ em: h.em, tipo: "etapa", h })),
    ...d.reunioes.map((r: any) => ({ em: r.criada_em, tipo: "reuniao", r })),
    ...d.vendas.map((v: any) => ({ em: v.data, tipo: "venda", v })),
    ...d.ligacoes.map((c: any) => ({ em: c.em, tipo: "twilio", c })),
  ].sort((a, b) => (b.em || "").localeCompare(a.em || ""));

  const ABAS: [string, string, number?][] = [["linha", "Linha do tempo", linha.length], ["whats", "WhatsApp", d.mensagens.length], ["reunioes", "Reuniões", d.reunioes.length], ["exact", "Exact"]];

  return (
    <div className="pb-10">
      {/* topo */}
      <div className="px-6 pt-6 lg:px-8">
        <button className="group mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-brand-700" onClick={() => nav(-1)}>
          <ArrowLeft size={14} className="transition-transform group-hover:-translate-x-0.5" />Voltar
        </button>
        <div className="card relative overflow-hidden">
          <div className="relative h-20 overflow-hidden bg-gradient-to-r from-ink via-brand-800 to-brand-600">
            <div className="absolute inset-0 opacity-10 [background-image:radial-gradient(white_1px,transparent_1px)] [background-size:18px_18px]" />
            <div className="absolute -right-10 -top-16 h-40 w-40 rounded-full bg-accent-500/30 blur-3xl" />
          </div>
          <div className="relative flex flex-wrap items-end justify-between gap-4 px-6 pb-5">
            <div className="flex items-end gap-4">
              <div className="-mt-7 animate-pop rounded-full ring-4 ring-white"><Avatar nome={l.nome} tam={12} /></div>
              <div className="pt-3">
                <h1 className="text-2xl font-bold tracking-tight text-ink">{l.nome}</h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                  <span>{l.curso}</span>
                  <Badge cor="blue">{funil?.nome.trim()} › {l.etapa?.trim()}</Badge>
                  <span className="flex items-center gap-1 text-xs text-slate-400"><Clock size={12} />há {desde(l.etapa_desde || l.registrado_em)} na etapa</span>
                  {difExact && <Badge cor="orange">na Exact: {l.etapa_exact.trim()}</Badge>}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {fone && <a className="btn-s" href={`tel:+${fone55}`}><Phone size={15} />Ligar</a>}
              {d.hub_url
                ? <a className="btn-s hover:!border-emerald-300 hover:!bg-emerald-50 hover:!text-emerald-700" target="_blank" href={d.hub_url} title="Abrir a conversa no Hub"><MessageCircle size={15} />WhatsApp</a>
                : fone && <a className="btn-s hover:!border-emerald-300 hover:!bg-emerald-50 hover:!text-emerald-700" target="_blank" href={`https://wa.me/${fone55}`} title="Ainda não há conversa no Hub: abre o WhatsApp"><MessageCircle size={15} />WhatsApp</a>}
              <button className="btn-s" onClick={() => setModal("tarefa")}><ListPlus size={15} />Tarefa</button>
              <button className="btn-s" onClick={() => setModal("etapa")}><ArrowRightLeft size={15} />Mover etapa</button>
              {l.link_publico && <a className="btn-s" target="_blank" href={l.link_publico}><ExternalLink size={15} />Exact</a>}
              <button className="btn-a" onClick={() => setModal("atividade")}><Plus size={16} />Registrar contato</button>
            </div>
          </div>
          {etapasFunil.length > 0 && idxEtapa >= 0 && (
            <div className="flex gap-1 overflow-x-auto px-6 pb-5">
              {etapasFunil.filter((e) => e.tipo === "aberta" || e.nome.trim() === l.etapa?.trim()).map((e, i) => {
                const atual = e.nome.trim() === l.etapa?.trim();
                const antes = etapasFunil.indexOf(e) < idxEtapa;
                return (
                  <div key={e.nome} className="min-w-20 flex-1" title={e.nome.trim()}>
                    <div className={`h-1.5 rounded-full ${atual ? (e.tipo === "perdido" ? "bg-red-400" : e.tipo === "ganho" ? "bg-emerald-500" : "bg-accent-500") : antes ? "bg-brand-500" : "bg-slate-200"} bar-grow`} style={{ animationDelay: `${i * 0.05}s` }} />
                    <div className={`mt-1 truncate text-[10px] ${atual ? "font-semibold text-ink" : "text-slate-400"}`}>{e.nome.trim()}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-5 px-6 pt-5 lg:grid-cols-3 lg:px-8">
        <div className="stagger space-y-5">
          <Bloco titulo="Dados">
            <Campo r="Telefone" v={[l.telefone1, l.telefone2].filter(Boolean).join(" / ")} />
            <Campo r="E-mail" v={l.email} />
            <Campo r="Cidade" v={[l.cidade, l.estado].filter(Boolean).join(" / ")} />
            <Campo r="Origem" v={[l.origem, l.sub_origem].filter(Boolean).join(" › ")} />
            <Campo r={l.id >= 9e9 ? "SDR (roleta do CRM)" : "SDR (Exact)"} v={l.sdr_nome} />
            <Campo r="Entrou em" v={dt(l.registrado_em)} />
            <Campo r={l.id >= 9e9 ? "ID (só no CRM)" : "ID Exact"} v={l.id} />
            <div className="mt-4 grid grid-cols-2 gap-2">
              <label className="text-xs font-medium text-slate-500">Responsável no CRM
                <select className="inp mt-1 w-full" value={l.responsavel_user_id || ""} onChange={(e) => patch({ responsavel_user_id: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">—</option>{meta.usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
                </select></label>
              <label className="text-xs font-medium text-slate-500">Valor previsto
                <input className="inp mt-1 w-full" type="number" defaultValue={l.valor_previsto || ""} onBlur={(e) => patch({ valor_previsto: e.target.value ? Number(e.target.value) : null })} /></label>
            </div>
          </Bloco>

          {l.extras && Object.keys(l.extras).length > 0 && (
            <Bloco titulo="Formulário da landing page">
              {Object.entries(l.extras).map(([k, v]) => <Campo key={k} r={k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())} v={String(v ?? "")} />)}
            </Bloco>
          )}

          {d.nat && (
            <div className="card overflow-hidden">
              <div className="flex items-center gap-2 bg-gradient-to-r from-violet-600 to-brand-700 px-5 py-3 text-white">
                <Bot size={17} /><h3 className="text-sm font-semibold">Qualificação da NAT</h3>
                {d.nat.etapa && <span className="ml-auto rounded-full bg-white/20 px-2 py-0.5 text-[11px]">{d.nat.etapa}</span>}
              </div>
              <div className="px-5 py-3 text-sm">
                <Campo r="Formação" v={d.nat.formacao} />
                <Campo r="Conclusão" v={d.nat.ano_conclusao} />
                <Campo r="Atuação" v={d.nat.atuacao} />
                <Campo r="Motivação" v={d.nat.motivacao} />
                <Campo r="Investimento" v={d.nat.faixa_investimento} />
                {d.nat.transferido_em && <Campo r="Passou p/ humano" v={`${dt(d.nat.transferido_em)} · ${d.nat.transferido_motivo || ""}`} />}
              </div>
            </div>
          )}

          <Bloco titulo="Tarefas" acao={<button className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-600 transition hover:bg-brand-50" onClick={() => setModal("tarefa")}><Plus size={13} />nova</button>}>
            {d.tarefas.length === 0 && <div className="py-2 text-sm text-slate-400">Nenhuma tarefa</div>}
            {d.tarefas.map((t: any) => <TarefaLinha key={t.id} t={t} onMudou={carregar} />)}
          </Bloco>
        </div>

        <div className="lg:col-span-2">
          <div className="mb-4 inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            {ABAS.map(([k, r, c]) => (
              <button key={k} onClick={() => setAba(k)} className={`chip flex items-center gap-1.5 ${aba === k ? "chip-on" : ""}`}>
                {r}{c !== undefined && <span className={`rounded-full px-1.5 text-[10px] ${aba === k ? "bg-white/20" : "bg-slate-100 text-slate-500"}`}>{c}</span>}
              </button>
            ))}
          </div>

          <div key={aba} className="animate-page-in">
            {aba === "linha" && (
              linha.length === 0 ? <div className="card"><Vazio icone={<FileText size={20} />} titulo="Sem eventos ainda" sub="Registre o primeiro contato com o lead." /></div> : (
                <div className="relative space-y-3 pl-11">
                  <div className="absolute bottom-2 left-[17px] top-2 w-px bg-gradient-to-b from-brand-200 via-slate-200 to-transparent" />
                  {linha.map((x: any, i) => {
                    const [Ic, cls] = PONTO[x.tipo];
                    return (
                      <div key={i} className="relative animate-rise" style={{ animationDelay: `${Math.min(i, 12) * 0.03}s` }}>
                        <span className={`absolute -left-11 top-2 grid h-9 w-9 place-items-center rounded-full ring-4 ring-paper ${cls}`}><Ic size={15} /></span>
                        <div className="card card-hover p-3.5 text-sm">
                          <div className="mb-1 text-[11px] font-medium text-slate-400">{dt(x.em)}</div>
                          {x.tipo === "atividade" && <>
                            <div className="flex flex-wrap items-center gap-2"><b>{TIPO_AT[x.a.tipo]?.[0]}</b>{x.a.resultado && <Badge cor={RES[x.a.resultado]?.[1]}>{RES[x.a.resultado]?.[0]}</Badge>}<span className="text-xs text-slate-400">por {x.a.usuario_nome}</span>{x.a.exact_timeline && <Badge>na Exact</Badge>}</div>
                            {x.a.descricao && <div className="mt-1.5 whitespace-pre-wrap rounded-lg bg-slate-50 p-2.5 text-slate-600">{x.a.descricao}</div>}
                          </>}
                          {x.tipo === "etapa" && <div>{x.h.de ? <><span className="text-slate-500">{x.h.de.trim()}</span> → </> : "Entrou em "}<b>{x.h.para?.trim()}</b> {x.h.descarte && <Badge cor="red">descarte</Badge>}{x.h.motivo && <span className="text-slate-500">· {x.h.motivo}</span>}{x.h.valor && <Badge cor="green">{brl(x.h.valor)}</Badge>} <span className="text-xs text-slate-400">{x.h.origem === "crm" ? `no CRM por ${x.h.usuario || ""}` : "na Exact"}</span></div>}
                          {x.tipo === "reuniao" && <div className="flex flex-wrap items-center gap-1.5">Reunião marcada para <b>{dt(x.r.inicio)}</b> com {x.r.consultora_nome || "—"} <Badge cor={TIPO_REUNIAO[x.r.tipo]?.[1]}>{TIPO_REUNIAO[x.r.tipo]?.[0] || x.r.tipo}</Badge> <span className="text-xs text-slate-400">por {x.r.sdr_nome || "—"}</span></div>}
                          {x.tipo === "venda" && <div><b className="text-accent-600">Venda</b> de <b>{brl(x.v.valor)}</b> · {x.v.consultora_nome}</div>}
                          {x.tipo === "entrada" && <div><span className="text-slate-700">{x.a.descricao}</span> <span className="text-xs text-slate-400">· {x.a.usuario_nome}</span></div>}
                          {x.tipo === "twilio" && <div>Ligação pelo Hub ({x.c.user_name || "—"}) <Badge cor={x.c.status === "completed" ? "green" : "amber"}>{x.c.status === "completed" ? `${x.c.duration || 0}s` : x.c.status}</Badge></div>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            )}

            {aba === "whats" && (
              <div className="card overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-100 bg-white px-4 py-3">
                  <div className="flex items-center gap-2.5"><Avatar nome={l.nome} tam={8} /><div><div className="text-sm font-semibold">{l.nome}</div><div className="text-xs text-slate-500">{l.telefone1}</div></div></div>
                  {d.hub_url && <a className="btn-s text-xs" target="_blank" href={d.hub_url}>Responder pelo Hub<ExternalLink size={13} /></a>}
                </div>
                <div className="max-h-[65vh] space-y-2 overflow-y-auto bg-[#efeae2] p-4 [background-image:radial-gradient(rgba(11,29,53,.05)_1px,transparent_1px)] [background-size:16px_16px]">
                  {d.mensagens.length === 0 && <Vazio icone={<MessageCircle size={20} />} titulo="Nenhuma conversa no Hub" sub="Não há mensagens com este telefone." />}
                  {[...d.mensagens].reverse().map((m: any, i: number, arr: any[]) => {
                    const sai = m.direction === "outbound"; const ia = m.sent_by_ai || m.nat_etapa;
                    return (
                      <div key={m.id} className={`flex animate-rise ${sai ? "justify-end" : ""}`} style={{ animationDelay: `${Math.max(0, i - arr.length + 12) * 0.025}s` }}>
                        <div className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm shadow-sm ${sai ? (ia ? "rounded-tr-md bg-violet-100" : "rounded-tr-md bg-[#d9fdd3]") : "rounded-tl-md bg-white"}`}>
                          <div className="whitespace-pre-wrap break-words">{m.content || `[${m.message_type}]`}</div>
                          <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-500">{sai ? (ia ? <><Bot size={10} />NAT · </> : (m.enviado_por ? m.enviado_por + " · " : "")) : ""}{dt(m.timestamp)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {aba === "reunioes" && (
              <div className="card overflow-hidden">
                <table className="w-full"><thead><tr>{["Quando", "Status", "Consultora", "Agendou", "Criada"].map((c) => <th key={c} className="th">{c}</th>)}</tr></thead>
                  <tbody>{d.reunioes.map((r: any) => (
                    <tr key={r.id} className="hover:bg-brand-50/40"><td className="td font-medium">{dt(r.inicio)}</td><td className="td"><Badge cor={TIPO_REUNIAO[r.tipo]?.[1]}>{TIPO_REUNIAO[r.tipo]?.[0] || r.tipo}</Badge></td>
                      <td className="td">{r.consultora_nome}</td><td className="td">{r.sdr_nome}</td><td className="td text-slate-500">{dt(r.criada_em)}</td></tr>
                  ))}{d.reunioes.length === 0 && <tr><td colSpan={5}><Vazio icone={<CalendarDays size={20} />} titulo="Nenhuma reunião" /></td></tr>}</tbody></table>
              </div>
            )}

            {aba === "exact" && (
              <div className="card p-5 text-sm">
                {Object.keys(l.exact || {}).length === 0 ? <Vazio titulo="Sem campos extras" /> :
                  <div className="grid gap-x-6 sm:grid-cols-2">{Object.entries(l.exact).map(([k, v]: any) => <Campo key={k} r={k} v={typeof v === "object" ? JSON.stringify(v) : String(v ?? "")} />)}</div>}
              </div>
            )}
          </div>
        </div>
      </div>

      {modal === "atividade" && <NovaAtividade id={l.id} onClose={() => setModal("")} onOk={() => { setModal(""); carregar(); }} />}
      {modal === "tarefa" && <NovaTarefa leadId={l.id} onClose={() => setModal("")} onOk={() => { setModal(""); carregar(); }} usuarioId={usuario.id} />}
      {modal === "etapa" && (
        <Modal titulo="Mover para etapa" onClose={() => { setModal(""); setFunilAlvo(null); }}>
          <p className="mb-3 text-xs text-slate-500">Muda a etapa só no CRM. A Exact não é alterada; se o lead for movido lá depois, o CRM acompanha.</p>
          <label className="mb-3 block text-xs font-medium text-slate-500">Funil
            <select className="inp mt-1 w-full" value={alvo} onChange={(e) => setFunilAlvo(Number(e.target.value))}>
              {meta.funis.filter((f) => f.ativo || f.id === l.funil_id).map((f) => <option key={f.id} value={f.id}>{f.nome.trim()}{f.id === l.funil_id ? " (atual)" : ""}</option>)}
            </select></label>
          <div className="space-y-1.5">{etapasAlvo.map((e) => (
            <button key={e.nome} disabled={alvo === l.funil_id && e.nome === l.etapa?.trim()} className={`btn-s w-full justify-start ${e.tipo === "ganho" ? "!text-emerald-700" : e.tipo === "perdido" ? "!text-red-600" : ""}`}
              onClick={() => e.tipo === "aberta" ? moverPara(e.nome) : (setModal(""), setConfirmar(e))}>{e.nome}</button>
          ))}</div>
        </Modal>
      )}
      {confirmar && <ConfirmarEtapa etapa={confirmar.nome} tipo={confirmar.tipo} nome={l.nome} valorAtual={l.valor_previsto}
        onClose={() => setConfirmar(null)} onOk={(x) => moverPara(confirmar.nome, x)} />}
    </div>
  );
}

function Bloco({ titulo, acao, children }: { titulo: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <div className="card p-5 text-sm">
      <div className="mb-2 flex items-center justify-between"><h3 className="font-semibold text-ink">{titulo}</h3>{acao}</div>
      {children}
    </div>
  );
}

function Campo({ r, v }: { r: string; v: any }) {
  return <div className="flex justify-between gap-3 border-b border-dashed border-slate-100 py-2 last:border-0"><span className="text-slate-500">{r}</span><span className="break-all text-right font-medium text-ink">{v || "—"}</span></div>;
}

export function TarefaLinha({ t, onMudou, mostrarLead }: { t: any; onMudou: () => void; mostrarLead?: boolean }) {
  const atrasada = t.status === "aberta" && t.vence_em && new Date(t.vence_em) < new Date();
  const feita = t.status === "concluida";
  const alternar = () => api(`/tarefas/${t.id}`, { method: "PATCH", body: { status: feita ? "aberta" : "concluida" } }).then(onMudou).catch((e) => alert(e.message));
  return (
    <div className="flex items-start gap-3 border-b border-slate-100 py-2.5 last:border-0">
      <button onClick={alternar} disabled={t.origem === "exact"} title={t.origem === "exact" ? "Tarefa da Exact: conclua lá" : feita ? "Reabrir" : "Concluir"}
        className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 transition-all duration-200 ${feita ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 hover:border-brand-500 hover:bg-brand-50"} disabled:cursor-not-allowed disabled:opacity-50`}>
        {feita && <svg viewBox="0 0 12 12" className="h-3 w-3 animate-pop"><path d="M2.5 6.5l2.2 2.2 4.8-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
      </button>
      <div className="min-w-0 flex-1">
        <div className={`text-sm transition-colors ${feita ? "text-slate-400 line-through" : "font-medium text-ink"}`}>{t.titulo} {t.origem === "exact" && <Badge>Exact</Badge>}</div>
        <div className={`mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs ${atrasada ? "font-medium text-red-600" : "text-slate-500"}`}>
          <Clock size={11} />{t.vence_em ? dt(t.vence_em) : "sem prazo"}{atrasada && <Badge cor="red">atrasada</Badge>}{t.responsavel ? <span className="text-slate-400">· {t.responsavel}</span> : ""}
          {mostrarLead && t.lead_id && <> · <Link className="font-medium text-brand-600 hover:underline" to={`/leads/${t.lead_id}`}>{t.lead_nome || `lead ${t.lead_id}`}</Link></>}
        </div>
      </div>
    </div>
  );
}

function Opcao({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: ReactNode }) {
  return <button onClick={onClick} className={`flex flex-col items-center gap-1 rounded-xl border-2 px-2 py-2.5 text-xs font-medium transition-all duration-200 ${ativo ? "border-brand-500 bg-brand-50 text-brand-700 shadow-sm" : "border-slate-200 text-slate-600 hover:border-slate-300"}`}>{children}</button>;
}

export function NovaAtividade({ id, onClose, onOk }: { id: number; onClose: () => void; onOk: () => void }) {
  const [tipo, setTipo] = useState("ligacao");
  const [resultado, setResultado] = useState("atendeu");
  const [descricao, setDescricao] = useState("");
  const [exact, setExact] = useState(false);
  const [indo, setIndo] = useState(false);
  const salvar = async () => {
    setIndo(true);
    try { await api(`/leads/${id}/atividades`, { method: "POST", body: { tipo, resultado: tipo === "ligacao" ? resultado : null, descricao, enviar_exact: exact } }); onOk(); }
    catch (e: any) { alert(e.message); setIndo(false); }
  };
  return (
    <Modal titulo="Registrar contato" onClose={onClose}>
      <div className="mb-3 grid grid-cols-4 gap-2">{Object.entries(TIPO_AT).map(([k, [r, Ic]]) => (
        <Opcao key={k} ativo={tipo === k} onClick={() => setTipo(k)}><Ic size={18} />{r}</Opcao>
      ))}</div>
      {tipo === "ligacao" && <div className="mb-3 grid animate-pop grid-cols-2 gap-2">{Object.entries(RES).map(([k, [r]]) => (
        <Opcao key={k} ativo={resultado === k} onClick={() => setResultado(k)}>{r}</Opcao>
      ))}</div>}
      <textarea className="inp mb-3 h-24 w-full resize-none" placeholder="O que foi conversado? (opcional)" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      <label className="mb-5 flex cursor-pointer items-center gap-2 text-sm text-slate-600"><input type="checkbox" className="accent-brand-600" checked={exact} onChange={(e) => setExact(e.target.checked)} />Registrar também na timeline da Exact</label>
      <div className="flex justify-end gap-2"><button className="btn-s" onClick={onClose}>Cancelar</button><button className="btn-p" disabled={indo} onClick={salvar}>{indo ? "Salvando…" : "Salvar"}</button></div>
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
      <label className="text-xs font-medium text-slate-500">Título</label>
      <input className="inp mb-3 mt-1 w-full" value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Título" />
      <div className="mb-3 grid grid-cols-2 gap-2">
        <label className="text-xs font-medium text-slate-500">Prazo<input className="inp mt-1 w-full" type="datetime-local" value={vence} onChange={(e) => setVence(e.target.value)} /></label>
        <label className="text-xs font-medium text-slate-500">Responsável<select className="inp mt-1 w-full" value={resp} onChange={(e) => setResp(e.target.value)}>{meta.usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select></label>
      </div>
      <textarea className="inp mb-5 h-20 w-full resize-none" placeholder="Detalhes (opcional)" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      <div className="flex justify-end gap-2"><button className="btn-s" onClick={onClose}>Cancelar</button><button className="btn-p" disabled={!titulo} onClick={salvar}>Criar tarefa</button></div>
    </Modal>
  );
}
