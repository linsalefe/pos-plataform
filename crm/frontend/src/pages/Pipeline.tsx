import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlarmClock, ArrowRightLeft, CalendarClock, ChevronsLeftRight, Clock, Columns3, GitCompareArrows, Hourglass,
  Info, ListPlus, ListTodo, MessageCircle, PhoneCall, Search, Settings2, Undo2, UserRound, X,
} from "lucide-react";
import { api } from "../api";
import { Cabecalho, useApp } from "../App";
import { Avatar, brl, desde, dt, Erro, n, tel } from "../ui";
import { ConfirmarEtapa, DESCARTE } from "../components/MoverEtapa";
import { NovaAtividade, NovaTarefa } from "./LeadFicha";
import { abrirWhats } from "../components/whats";

type Card = any;
type Coluna = { nome: string; tipo: string; total: number; valor: number; parados: number; cards: Card[] };

const dias = (v?: string | null) => (v ? Math.floor((Date.now() - +new Date(v.replace(" ", "T"))) / 864e5) : 0);
const hoje = () => new Date().toISOString().slice(0, 10);

export default function Pipeline() {
  const { meta, usuario } = useApp();
  const nav = useNavigate();
  const ativos = meta.funis.filter((f) => f.ativo);
  const [funil, setFunil] = useState(() => localStorage.getItem("crm_funil") || String(ativos.find((f) => /p[oó]s/i.test(f.nome))?.id || ativos[0]?.id || ""));
  const [q, setQ] = useState("");
  const [busca, setBusca] = useState("");
  const [f, setF] = useState({ curso: "", sdr: "", responsavel: "", parados: "", com_reuniao: false, atrasadas: false, divergentes: false });
  const [cols, setCols] = useState<Coluna[] | null>(null);
  const [info, setInfo] = useState<any>(null);
  const [erro, setErro] = useState("");
  const [arrastando, setArrastando] = useState<Card | null>(null);
  const [sobre, setSobre] = useState("");
  const [abertas, setAbertas] = useState<string[]>([]);   // colunas de ganho/perda expandidas
  const [pedir, setPedir] = useState<{ card: Card; para: Coluna } | null>(null);
  const [acao, setAcao] = useState<{ tipo: "atividade" | "tarefa" | "mover"; card: Card } | null>(null);
  const [toast, setToast] = useState<{ txt: string; desfazer?: () => void; erro?: boolean } | null>(null);
  const [carregandoMais, setCarregandoMais] = useState("");
  const toastT = useRef<any>(null);

  const params = useMemo(() => ({
    funil_id: funil, q: busca, curso: f.curso, sdr: f.sdr, responsavel: f.responsavel, parados: f.parados,
    com_reuniao: f.com_reuniao || "", atrasadas: f.atrasadas || "", divergentes: f.divergentes || "",
  }), [funil, busca, f]);

  const carregar = (silencioso = false) => {
    if (!silencioso) setCols(null);
    return api("/pipeline", { params: { ...params, por_etapa: 40 } })
      .then((d) => { setCols(d.colunas); setInfo({ funil: d.funil, divergentes: d.divergentes }); })
      .catch((e) => setErro(e.message));
  };
  useEffect(() => { localStorage.setItem("crm_funil", funil); carregar(); }, [params]);
  useEffect(() => { const t = setTimeout(() => setBusca(q), 400); return () => clearTimeout(t); }, [q]);

  const avisar = (txt: string, desfazer?: () => void, erro = false) => {
    clearTimeout(toastT.current); setToast({ txt, desfazer, erro });
    toastT.current = setTimeout(() => setToast(null), desfazer ? 7000 : 3500);
  };

  // move o card na tela na hora; se a API recusar, volta
  const moverLocal = (card: Card, de: string, para: string, extra: any = {}) => {
    setCols((cs) => cs && cs.map((c) => {
      if (c.nome.trim() === de) return { ...c, total: c.total - 1, cards: c.cards.filter((x) => x.id !== card.id) };
      if (c.nome.trim() === para) return { ...c, total: c.total + 1, cards: [{ ...card, ...extra, etapa: para, etapa_desde: new Date().toISOString(), etapa_crm_em: new Date().toISOString() }, ...c.cards] };
      return c;
    }));
  };
  const mover = async (card: Card, para: Coluna, extra: { motivo?: string; valor?: number } = {}, voltando = false) => {
    const de = (card.etapa || "").trim(); const alvo = para.nome.trim();
    if (de === alvo) return;
    moverLocal(card, de, alvo, extra.valor ? { valor_previsto: extra.valor } : {});
    try {
      await api(`/leads/${card.id}/etapa`, { method: "POST", body: { etapa: alvo, ...extra } });
      const origem = cols?.find((c) => c.nome.trim() === de);
      if (voltando) avisar(`${card.nome} voltou para ${alvo}`);
      else avisar(`${card.nome} → ${alvo}`, origem && origem.tipo === "aberta" ? () => mover({ ...card, etapa: alvo }, origem, {}, true) : undefined);
      carregar(true);
    } catch (e: any) {
      moverLocal({ ...card, etapa: alvo }, alvo, de);
      avisar(e.message, undefined, true);
    }
  };
  const soltar = (para: Coluna) => {
    setSobre("");
    const card = arrastando; setArrastando(null);
    if (!card || (card.etapa || "").trim() === para.nome.trim()) return;
    if (para.tipo === "aberta") mover(card, para); else setPedir({ card, para });
  };

  const maisCards = async (c: Coluna) => {
    setCarregandoMais(c.nome);
    try {
      const d = await api("/pipeline/coluna", { params: { ...params, etapa: c.nome, offset: c.cards.length, limite: 40 } });
      setCols((cs) => cs && cs.map((x) => x.nome === c.nome ? { ...x, cards: [...x.cards, ...d.cards.filter((k: Card) => !x.cards.some((y) => y.id === k.id))] } : x));
    } finally { setCarregandoMais(""); }
  };

  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  const sdrs = useMemo(() => {
    const ativos = meta.vendedores.filter((v) => v.ativo);
    const so = ativos.filter((v) => v.papel === "sdr");   // enquanto os papéis não forem definidos em Configurações, lista todos
    return (so.length ? so : ativos).map((v) => v.nome);
  }, [meta]);
  const nFiltros = [f.curso, f.sdr, f.responsavel, f.parados, f.com_reuniao, f.atrasadas, f.divergentes].filter(Boolean).length;
  const maxTotal = Math.max(1, ...(cols || []).filter((c) => c.tipo === "aberta").map((c) => c.total));
  const totalAbertos = (cols || []).filter((c) => c.tipo === "aberta").reduce((a, c) => a + c.total, 0);
  const valorAberto = (cols || []).filter((c) => c.tipo === "aberta").reduce((a, c) => a + c.valor, 0);

  return (
    <div className="flex h-[calc(100vh-57px)] flex-col lg:h-screen">
      <Cabecalho titulo="Pipeline" icone={<Columns3 size={20} />}
        sub={cols ? `${n(totalAbertos)} leads em aberto${valorAberto ? ` · ${brl(valorAberto)} previsto` : ""}` : "Carregando funil…"}>
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="inp w-60 pl-9" placeholder="Buscar nome ou telefone…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="inp font-medium" value={funil} onChange={(e) => setFunil(e.target.value)}>
          {ativos.map((x) => <option key={x.id} value={x.id}>{x.nome.trim()} ({n(x.leads)})</option>)}
        </select>
        {usuario.admin && <button className="btn-s" title="Criar funis e editar etapas" onClick={() => nav(`/funis?f=${funil}`)}><Settings2 size={15} />Editar funil</button>}
      </Cabecalho>

      {/* filtros */}
      <div className="flex flex-wrap items-center gap-2 px-6 pt-2 lg:px-8">
        <Chip on={f.responsavel === String(usuario.id)} onClick={() => set("responsavel", f.responsavel === String(usuario.id) ? "" : String(usuario.id))} ic={<UserRound size={13} />}>Meus leads</Chip>
        <Chip on={!!f.parados} onClick={() => set("parados", f.parados ? "" : "7")} ic={<Hourglass size={13} />} tom="amber">Parados +7 dias</Chip>
        <Chip on={f.com_reuniao} onClick={() => set("com_reuniao", !f.com_reuniao)} ic={<CalendarClock size={13} />}>Com reunião</Chip>
        <Chip on={f.atrasadas} onClick={() => set("atrasadas", !f.atrasadas)} ic={<AlarmClock size={13} />} tom="red">Tarefa atrasada</Chip>
        <Chip on={f.divergentes} onClick={() => set("divergentes", !f.divergentes)} ic={<GitCompareArrows size={13} />} tom="orange">
          Diferente da Exact{info?.divergentes ? <span className="ml-1 rounded-full bg-accent-500 px-1.5 text-[10px] text-white">{info.divergentes}</span> : null}
        </Chip>
        <span className="mx-1 h-5 w-px bg-slate-200" />
        <select className="inp !py-1 text-xs" value={f.sdr} onChange={(e) => set("sdr", e.target.value)}>
          <option value="">Todos os SDRs</option>{sdrs.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="inp !py-1 text-xs" value={f.responsavel} onChange={(e) => set("responsavel", e.target.value)}>
          <option value="">Qualquer responsável</option>{meta.usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
        </select>
        <select className="inp max-w-52 !py-1 text-xs" value={f.curso} onChange={(e) => set("curso", e.target.value)}>
          <option value="">Todos os cursos</option>{meta.cursos.map((c) => <option key={c.sub_origem} value={c.sub_origem}>{c.nome}</option>)}
        </select>
        {nFiltros > 0 && <button className="flex animate-pop items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100" onClick={() => setF({ curso: "", sdr: "", responsavel: "", parados: "", com_reuniao: false, atrasadas: false, divergentes: false })}><X size={13} />Limpar ({nFiltros})</button>}
        <span className="ml-auto hidden items-center gap-1.5 text-[11px] text-slate-400 xl:flex" title="Durante a transição, a Exact continua sendo usada. Mover aqui muda só a etapa do CRM; se o lead for movido na Exact depois, o CRM acompanha.">
          <Info size={13} />Modo paralelo: mover aqui não altera a Exact
        </span>
      </div>

      {erro && <Erro msg={erro} />}
      <div className="flex flex-1 gap-3 overflow-x-auto px-6 pb-6 pt-4 lg:px-8">
        {!cols ? Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="w-72 shrink-0 space-y-2 rounded-2xl bg-slate-100/80 p-3">
            <div className="skeleton h-6 w-32" />{Array.from({ length: 4 - (i % 2) }).map((_, j) => <div key={j} className="skeleton h-24" />)}
          </div>
        )) : cols.map((c, ci) => {
          const cor = c.tipo === "ganho" ? "bg-emerald-500" : c.tipo === "perdido" ? "bg-red-400" : "bg-brand-500";
          const fechada = c.tipo !== "aberta" && !abertas.includes(c.nome) && !(arrastando && sobre === c.nome);
          const alvoDrop = arrastando && (arrastando.etapa || "").trim() !== c.nome.trim();
          const dragProps = {
            onDragOver: (e: React.DragEvent) => { if (arrastando) { e.preventDefault(); if (sobre !== c.nome) setSobre(c.nome); } },
            onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(""); },
            onDrop: (e: React.DragEvent) => { e.preventDefault(); soltar(c); },
          };
          if (fechada) {
            return (
              <button key={c.nome} {...dragProps} onClick={() => setAbertas((a) => [...a, c.nome])} style={{ animationDelay: `${ci * 0.04}s` }}
                className={`flex w-14 shrink-0 animate-rise flex-col items-center gap-3 rounded-2xl border-2 border-dashed py-4 transition-colors ${alvoDrop ? (c.tipo === "ganho" ? "border-emerald-300 bg-emerald-50" : "border-red-300 bg-red-50") : "border-transparent bg-slate-100/80 hover:bg-slate-200/60"}`}
                title={`${c.nome.trim()}: clique para abrir${c.tipo !== "aberta" ? " · arraste um card aqui para registrar " + (c.tipo === "ganho" ? "ganho" : "perda") : ""}`}>
                <span className={`h-2.5 w-2.5 rounded-full ${cor}`} />
                <span className="rounded-full bg-white px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600 shadow-sm">{n(c.total)}</span>
                <span className="text-xs font-semibold text-slate-600 [writing-mode:vertical-rl]">{c.nome.trim()}</span>
                <ChevronsLeftRight size={14} className="mt-auto text-slate-400" />
              </button>
            );
          }
          return (
            <div key={c.nome} {...dragProps} style={{ animationDelay: `${ci * 0.04}s` }}
              className={`flex w-72 shrink-0 animate-rise flex-col rounded-2xl border-2 transition-all duration-200 ${sobre === c.nome && alvoDrop ? (c.tipo === "perdido" ? "border-red-300 bg-red-50" : c.tipo === "ganho" ? "border-emerald-300 bg-emerald-50" : "border-brand-300 bg-brand-50") : "border-transparent bg-slate-100/80"}`}>
              <div className="px-3 pb-2 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-white ${cor}`} />
                    <span className="truncate text-sm font-semibold text-ink">{c.nome.trim()}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    {c.parados > 0 && c.tipo === "aberta" && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700" title="Parados há mais de 7 dias nesta etapa">{n(c.parados)} parados</span>}
                    <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-600 shadow-sm">{n(c.total)}</span>
                    {c.tipo !== "aberta" && <button onClick={() => setAbertas((a) => a.filter((x) => x !== c.nome))} className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-600" title="Recolher"><ChevronsLeftRight size={13} /></button>}
                  </div>
                </div>
                {c.valor > 0 && <div className="mt-1 pl-[18px] text-xs font-medium text-emerald-600">{brl(c.valor)} {c.tipo === "ganho" ? "" : "previsto"}</div>}
                {c.tipo === "aberta" && <div className="mt-2 h-0.5 overflow-hidden rounded-full bg-slate-200"><div className={`bar-grow h-full ${cor}`} style={{ width: `${Math.min(100, (c.total / maxTotal) * 100)}%` }} /></div>}
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
                {c.cards.length === 0 && <div className="rounded-xl border-2 border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">{arrastando ? "Solte aqui" : "Vazio"}</div>}
                {c.cards.map((l, i) => (
                  <CardLead key={l.id} l={l} tipoColuna={c.tipo} atraso={Math.min(i, 8) * 0.025 + ci * 0.04}
                    arrastando={arrastando?.id === l.id}
                    onDragStart={() => setArrastando(l)} onDragEnd={() => { setArrastando(null); setSobre(""); }}
                    onAbrir={() => nav(`/leads/${l.id}`)} onAcao={(tipo) => setAcao({ tipo, card: l })} />
                ))}
                {c.total > c.cards.length && (
                  <button onClick={() => maisCards(c)} disabled={carregandoMais === c.nome}
                    className="w-full rounded-lg py-2 text-center text-xs font-medium text-brand-600 transition hover:bg-white disabled:opacity-60">
                    {carregandoMais === c.nome ? "Carregando…" : `Carregar mais (${n(c.total - c.cards.length)} restantes)`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {pedir && <ConfirmarEtapa etapa={pedir.para.nome.trim()} tipo={pedir.para.tipo} nome={pedir.card.nome} valorAtual={pedir.card.valor_previsto}
        onClose={() => setPedir(null)} onOk={(x) => { const p = pedir; setPedir(null); mover(p.card, p.para, x); }} />}
      {acao?.tipo === "atividade" && <NovaAtividade id={acao.card.id} onClose={() => setAcao(null)} onOk={() => { setAcao(null); avisar("Contato registrado"); }} />}
      {acao?.tipo === "tarefa" && <NovaTarefa leadId={acao.card.id} usuarioId={usuario.id} onClose={() => setAcao(null)} onOk={() => { setAcao(null); avisar("Tarefa criada"); carregar(true); }} />}
      {acao?.tipo === "mover" && cols && (
        <MenuMover card={acao.card} cols={cols} onClose={() => setAcao(null)}
          onEscolher={(c) => { const card = acao.card; setAcao(null); c.tipo === "aberta" ? mover(card, c) : setPedir({ card, para: c }); }} />
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 animate-pop items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-white shadow-2xl">
          <span className={toast.erro ? "text-red-300" : ""}>{toast.txt}</span>
          {toast.desfazer && <button onClick={() => { const f = toast.desfazer!; setToast(null); f(); }} className="flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-xs font-semibold text-accent-400 hover:bg-white/20"><Undo2 size={13} />Desfazer</button>}
          <button onClick={() => setToast(null)} className="text-white/50 hover:text-white"><X size={14} /></button>
        </div>
      )}
    </div>
  );
}

function Chip({ on, onClick, ic, children, tom = "brand" }: { on: boolean; onClick: () => void; ic: React.ReactNode; children: React.ReactNode; tom?: string }) {
  const ativo = { brand: "border-brand-300 bg-brand-50 text-brand-700", amber: "border-amber-300 bg-amber-50 text-amber-800", red: "border-red-300 bg-red-50 text-red-700", orange: "border-accent-400 bg-accent-50 text-accent-600" }[tom];
  return (
    <button onClick={onClick} className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all duration-200 ${on ? ativo + " shadow-sm" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>
      {ic}{children}
    </button>
  );
}

function CardLead({ l, tipoColuna, atraso, arrastando, onDragStart, onDragEnd, onAbrir, onAcao }: {
  l: Card; tipoColuna: string; atraso: number; arrastando: boolean;
  onDragStart: () => void; onDragEnd: () => void; onAbrir: () => void; onAcao: (t: "atividade" | "tarefa" | "mover") => void;
}) {
  const parado = tipoColuna === "aberta" ? dias(l.etapa_desde || l.registrado_em) : 0;
  const nivel = parado >= 7 ? "red" : parado >= 3 ? "amber" : "";
  const reuniaoHoje = l.reuniao_vigente && l.reuniao_vigente.slice(0, 10) === hoje();
  const difExact = l.etapa_exact && l.etapa_exact.trim() !== (l.etapa || "").trim();
  const fone = tel(l.telefone1); const fone55 = fone.startsWith("55") ? fone : "55" + fone;
  const parar = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <div draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; onDragStart(); }} onDragEnd={onDragEnd} onClick={onAbrir}
      style={{ animationDelay: `${atraso}s` }}
      className={`card group relative animate-rise cursor-grab overflow-hidden !rounded-xl p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lift active:cursor-grabbing ${arrastando ? "rotate-2 scale-95 opacity-40" : ""}`}>
      {nivel && <span className={`absolute inset-y-0 left-0 w-1 ${nivel === "red" ? "bg-red-400" : "bg-amber-400"}`} />}
      <div className="flex items-start gap-2.5">
        <Avatar nome={l.nome} tam={7} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-ink transition-colors group-hover:text-brand-700">{l.nome}</div>
          <div className="truncate text-xs text-slate-500">{l.curso}</div>
        </div>
      </div>
      {(l.reuniao_vigente || l.tarefas_abertas > 0 || l.responsavel || difExact) && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {l.reuniao_vigente && <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium ${reuniaoHoje ? "bg-accent-500 text-white" : "bg-brand-50 text-brand-700"}`}><CalendarClock size={11} />{reuniaoHoje ? "Hoje " + l.reuniao_vigente.slice(11, 16) : dt(l.reuniao_vigente)}</span>}
          {l.tarefas_atrasadas > 0 ? <span className="inline-flex items-center gap-1 rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-red-600"><AlarmClock size={11} />{l.tarefas_atrasadas} atrasada{l.tarefas_atrasadas > 1 ? "s" : ""}</span>
            : l.tarefas_abertas > 0 && <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600"><ListTodo size={11} />{l.tarefas_abertas}</span>}
          {l.responsavel && <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-700">{l.responsavel}</span>}
          {difExact && <span className="inline-flex items-center gap-1 rounded-md bg-accent-50 px-1.5 py-0.5 text-[11px] font-medium text-accent-600" title="Etapa na Exact (o CRM foi movido e a Exact não)"><GitCompareArrows size={11} />Exact: {l.etapa_exact.trim()}</span>}
        </div>
      )}
      <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-400">
        <span className="truncate">{l.sdr_nome || "sem SDR"}</span>
        <span className={`flex items-center gap-1 ${nivel === "red" ? "font-semibold text-red-500" : nivel === "amber" ? "font-medium text-amber-600" : ""}`} title="Tempo na etapa"><Clock size={11} />{desde(l.etapa_desde || l.registrado_em)}</span>
      </div>
      {/* ações rápidas */}
      <div onClick={parar} className="absolute bottom-1.5 right-2 flex translate-y-1 gap-0.5 rounded-lg bg-white/95 p-0.5 opacity-0 shadow-md ring-1 ring-slate-200 backdrop-blur transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100">
        {fone && <button title="Conversa no Hub" onClick={() => abrirWhats(l.id, fone55)} className="grid h-7 w-7 place-items-center rounded-md text-emerald-600 hover:bg-emerald-50"><MessageCircle size={14} /></button>}
        <button title="Registrar contato" onClick={() => onAcao("atividade")} className="grid h-7 w-7 place-items-center rounded-md text-brand-600 hover:bg-brand-50"><PhoneCall size={14} /></button>
        <button title="Nova tarefa" onClick={() => onAcao("tarefa")} className="grid h-7 w-7 place-items-center rounded-md text-slate-600 hover:bg-slate-100"><ListPlus size={14} /></button>
        <button title="Mover etapa" onClick={() => onAcao("mover")} className="grid h-7 w-7 place-items-center rounded-md text-slate-600 hover:bg-slate-100"><ArrowRightLeft size={14} /></button>
      </div>
    </div>
  );
}

function MenuMover({ card, cols, onClose, onEscolher }: { card: Card; cols: Coluna[]; onClose: () => void; onEscolher: (c: Coluna) => void }) {
  return (
    <div className="fixed inset-0 z-50 flex animate-fade items-start justify-center bg-ink/30 p-4 pt-[14vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div className="card w-full max-w-sm animate-pop p-4 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-1 text-sm font-semibold text-ink">Mover {card.nome}</div>
        <p className="mb-3 text-xs text-slate-500">Muda só no CRM. A Exact não é alterada.</p>
        <div className="max-h-[55vh] space-y-1 overflow-y-auto">
          {cols.map((c) => {
            const atual = c.nome.trim() === (card.etapa || "").trim();
            return (
              <button key={c.nome} disabled={atual} onClick={() => onEscolher(c)}
                className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition ${atual ? "bg-brand-50 font-semibold text-brand-700" : "hover:bg-slate-50"}`}>
                <span className={`h-2 w-2 rounded-full ${c.tipo === "ganho" ? "bg-emerald-500" : c.tipo === "perdido" ? "bg-red-400" : "bg-brand-400"}`} />
                {c.nome.trim()}{atual && <span className="ml-auto text-[11px] font-normal">atual</span>}
                {!atual && c.nome.trim() === DESCARTE && <span className="ml-auto text-[11px] text-slate-400">pede motivo</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
