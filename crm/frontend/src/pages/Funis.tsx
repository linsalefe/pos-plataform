import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Columns3, Eye, EyeOff, GripVertical, Info, Plus, Trophy, Workflow, XCircle } from "lucide-react";
import { api } from "../api";
import { Cabecalho, useApp } from "../App";
import { Badge, Modal, n } from "../ui";

const TIPOS: Record<string, [string, string]> = {
  aberta: ["Em andamento", "border-slate-200 bg-white text-slate-600"],
  ganho: ["Ganho", "border-emerald-200 bg-emerald-50 text-emerald-700"],
  perdido: ["Perda", "border-red-200 bg-red-50 text-red-700"],
};
const ID_CRM = 900_000_000;

export default function Funis() {
  const { meta, recarregarMeta, usuario } = useApp();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [uso, setUso] = useState<Record<string, number>>({});
  const [novoFunil, setNovoFunil] = useState(false);
  const [aviso, setAviso] = useState("");
  const [arr, setArr] = useState<number | null>(null);
  const [ordem, setOrdem] = useState<number[] | null>(null);
  const [nova, setNova] = useState({ nome: "", tipo: "aberta" });

  const funis = [...meta.funis].sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.ordem - b.ordem);
  const fid = Number(sp.get("f")) || funis[0]?.id;
  const funil = meta.funis.find((f) => f.id === fid);
  const etapasBase = meta.etapas.filter((e) => e.funil_id === fid).sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.posicao - b.posicao);
  const ativas = ordem ? ordem.map((id) => etapasBase.find((e) => e.id === id)!).filter(Boolean) : etapasBase.filter((e) => e.ativo);
  const inativas = etapasBase.filter((e) => !e.ativo);

  useEffect(() => { if (fid) api(`/config/funis/${fid}/uso`).then(setUso).catch(() => setUso({})); setOrdem(null); }, [fid, meta]);
  if (!usuario.admin) return <div className="p-6 text-sm">Só administradores.</div>;

  const ok = (txt: string) => { setAviso(txt); setTimeout(() => setAviso(""), 2500); };
  const falha = (e: any) => { alert(e.message); recarregarMeta(); };
  const salvarFunil = (body: any, txt = "Funil salvo") => api(`/config/funis/${fid}`, { method: "PATCH", body }).then(recarregarMeta).then(() => ok(txt)).catch(falha);
  const salvarEtapa = (id: number, body: any, txt = "Etapa salva") => api(`/config/etapas/${id}`, { method: "PATCH", body }).then(recarregarMeta).then(() => ok(txt)).catch(falha);
  const criarEtapa = () => {
    if (!nova.nome.trim()) return;
    api(`/config/funis/${fid}/etapas`, { method: "POST", body: nova }).then(() => { setNova({ nome: "", tipo: "aberta" }); recarregarMeta(); ok("Etapa criada"); }).catch(falha);
  };
  const soltar = (alvo: number) => {
    if (arr === null || arr === alvo) return setArr(null);
    const ids = ativas.map((e) => e.id);
    const de = ids.indexOf(arr), para = ids.indexOf(alvo);
    ids.splice(de, 1); ids.splice(para, 0, arr);   // descendo fica depois do alvo; subindo, antes
    setOrdem(ids); setArr(null);
    api(`/config/funis/${fid}/ordem`, { method: "PUT", body: { ids } }).then(recarregarMeta).then(() => ok("Ordem salva")).catch(falha);
  };
  const desativar = (e: any) => {
    const q = uso[e.nome.trim()] || 0;
    if (q && !confirm(`"${e.nome.trim()}" tem ${n(q)} lead(s). Ao desativar, ela some das opções de mover, mas esses leads continuam nela (aparecem no fim do pipeline) até serem movidos. Desativar?`)) return;
    salvarEtapa(e.id, { ativo: false }, "Etapa desativada");
  };
  const daExact = (fid ?? 0) < ID_CRM;

  return (
    <div className="pb-10">
      <Cabecalho titulo="Funis e etapas" icone={<Workflow size={20} />} sub="Crie funis e organize as etapas do pipeline">
        {aviso && <span className="animate-pop rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">✓ {aviso}</span>}
        <button className="btn-s" onClick={() => nav("/pipeline")}><Columns3 size={15} />Ver pipeline</button>
        <button className="btn-a" onClick={() => setNovoFunil(true)}><Plus size={16} />Novo funil</button>
      </Cabecalho>

      <div className="grid gap-5 px-6 pt-5 lg:grid-cols-[260px_1fr] lg:px-8">
        {/* lista de funis */}
        <div className="card h-fit overflow-hidden p-1.5">
          {funis.map((f) => (
            <button key={f.id} onClick={() => setSp({ f: String(f.id) })}
              className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition ${f.id === fid ? "bg-brand-700 text-white shadow" : "hover:bg-slate-50"} ${!f.ativo && f.id !== fid ? "text-slate-400" : ""}`}>
              <span className="truncate font-medium">{f.nome.trim()}</span>
              <span className={`shrink-0 text-[11px] tabular-nums ${f.id === fid ? "text-white/70" : "text-slate-400"}`}>{f.ativo ? n(f.leads) : "inativo"}</span>
            </button>
          ))}
        </div>

        {funil && (
          <div key={fid} className="animate-page-in space-y-5">
            <div className="card p-5">
              <div className="flex flex-wrap items-end gap-4">
                <label className="min-w-64 flex-1 text-xs font-medium text-slate-500">Nome do funil
                  <input key={funil.nome} className="inp mt-1 w-full text-base font-semibold text-ink" defaultValue={funil.nome.trim()}
                    onBlur={(e) => e.target.value.trim() !== funil.nome.trim() && salvarFunil({ nome: e.target.value })}
                    onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
                </label>
                {daExact && (
                  <label className="text-xs font-medium text-slate-500">Modo
                    <select className="inp mt-1 block" value={funil.modo} onChange={(e) => {
                      if (e.target.value === "nativo" && !confirm(`Passar "${funil.nome.trim()}" para NATIVO? Movimentos feitos na Exact deixam de mudar a etapa no CRM.`)) return;
                      salvarFunil({ modo: e.target.value });
                    }}><option value="espelho">Paralelo (Exact + CRM)</option><option value="nativo">Nativo (só CRM)</option></select>
                  </label>
                )}
                <button className={funil.ativo ? "btn-s" : "btn-p"} onClick={() => {
                  if (funil.ativo && !confirm(`Desativar o funil "${funil.nome.trim()}"? Ele some do pipeline (os leads continuam no CRM).`)) return;
                  salvarFunil({ ativo: !funil.ativo }, funil.ativo ? "Funil desativado" : "Funil ativado");
                }}>{funil.ativo ? <><EyeOff size={15} />Desativar</> : <><Eye size={15} />Ativar</>}</button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                {daExact ? <Badge cor="blue">veio da Exact</Badge> : <Badge cor="orange">criado no CRM</Badge>}
                {daExact && funil.nome_exact && funil.nome_exact.trim() !== funil.nome.trim() && <span>na Exact: <b>{funil.nome_exact.trim()}</b></span>}
                <span>{n(funil.leads)} leads</span>
              </div>
            </div>

            <div className="card overflow-hidden">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
                <div><h3 className="font-semibold text-ink">Etapas</h3>
                  <p className="text-xs text-slate-500">Arraste para reordenar. Clique no nome para renomear. Renomear muda o nome também nos leads e no histórico.</p></div>
              </div>
              <div className="divide-y divide-slate-100">
                {ativas.map((e, i) => {
                  const nomeEx = e.nome_exact?.trim();
                  return (
                    <div key={e.id} draggable onDragStart={() => setArr(e.id)} onDragEnd={() => setArr(null)}
                      onDragOver={(ev) => ev.preventDefault()} onDrop={() => soltar(e.id)}
                      className={`group flex flex-wrap items-center gap-3 px-4 py-2.5 transition ${arr === e.id ? "opacity-40" : "hover:bg-brand-50/40"}`}>
                      <GripVertical size={16} className="cursor-grab text-slate-300 group-hover:text-slate-500" />
                      <span className="w-5 text-xs tabular-nums text-slate-400">{i + 1}</span>
                      <input key={e.nome} className="inp min-w-48 flex-1 !border-transparent !bg-transparent font-medium text-ink hover:!border-slate-200 focus:!border-brand-400 focus:!bg-white"
                        defaultValue={e.nome.trim()}
                        onBlur={(ev) => ev.target.value.trim() && ev.target.value.trim() !== e.nome.trim() ? salvarEtapa(e.id, { nome: ev.target.value }, "Etapa renomeada") : (ev.target.value = e.nome.trim())}
                        onKeyDown={(ev) => ev.key === "Enter" && (ev.target as HTMLInputElement).blur()} />
                      {nomeEx && nomeEx !== e.nome.trim() && <span className="text-[11px] text-slate-400" title="Nome desta etapa na Exact">Exact: {nomeEx}</span>}
                      <span className="w-20 text-right text-xs tabular-nums text-slate-500">{n(uso[e.nome.trim()] || 0)} leads</span>
                      <select className={`inp !py-1 text-xs font-medium ${TIPOS[e.tipo]?.[1]}`} value={e.tipo} onChange={(ev) => salvarEtapa(e.id, { tipo: ev.target.value })}>
                        {Object.entries(TIPOS).map(([k, [r]]) => <option key={k} value={k}>{r}</option>)}
                      </select>
                      <button title="Desativar etapa" onClick={() => desativar(e)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-600"><EyeOff size={15} /></button>
                    </div>
                  );
                })}
                <div className="flex flex-wrap items-center gap-3 bg-slate-50/60 px-4 py-3">
                  <Plus size={16} className="text-brand-600" />
                  <input className="inp min-w-48 flex-1" placeholder="Nova etapa…" value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} onKeyDown={(e) => e.key === "Enter" && criarEtapa()} />
                  <select className="inp text-xs" value={nova.tipo} onChange={(e) => setNova({ ...nova, tipo: e.target.value })}>
                    {Object.entries(TIPOS).map(([k, [r]]) => <option key={k} value={k}>{r}</option>)}
                  </select>
                  <button className="btn-p" disabled={!nova.nome.trim()} onClick={criarEtapa}>Adicionar</button>
                </div>
              </div>
              {inativas.length > 0 && (
                <div className="border-t border-slate-100 px-5 py-3">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Desativadas</div>
                  <div className="flex flex-wrap gap-2">{inativas.map((e) => (
                    <button key={e.id} onClick={() => salvarEtapa(e.id, { ativo: true }, "Etapa reativada")} title="Reativar"
                      className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-slate-300 px-3 py-1 text-xs text-slate-500 transition hover:border-brand-400 hover:text-brand-700">
                      <Eye size={12} />{e.nome.trim()}
                    </button>
                  ))}</div>
                </div>
              )}
            </div>

            <div className="flex gap-3 rounded-2xl border border-brand-100 bg-brand-50/60 p-4 text-xs leading-relaxed text-brand-900">
              <Info size={16} className="mt-0.5 shrink-0 text-brand-600" />
              <div>
                <p><b className="inline-flex items-center gap-1"><Trophy size={12} />Ganho</b> e <b className="inline-flex items-center gap-1"><XCircle size={12} />Perda</b> definem as colunas finais do pipeline: ganho pede o valor do contrato, perda pede o motivo. A coluna "Descartado" existe sempre.</p>
                {daExact && <p className="mt-1">Este funil veio da Exact. O que você editar aqui vale só no CRM: a Exact não muda. Os leads que chegam da Exact já entram com os nomes daqui.</p>}
              </div>
            </div>
          </div>
        )}
      </div>

      {novoFunil && <NovoFunil onClose={() => setNovoFunil(false)} onOk={(id) => { setNovoFunil(false); recarregarMeta(); setSp({ f: String(id) }); ok("Funil criado"); }} />}
    </div>
  );
}

function NovoFunil({ onClose, onOk }: { onClose: () => void; onOk: (id: number) => void }) {
  const [nome, setNome] = useState("");
  const [etapas, setEtapas] = useState("Novo\nEm contato\nReunião agendada\nNegociação\nVendido");
  const [salvando, setSalvando] = useState(false);
  const criar = () => {
    setSalvando(true);
    api("/config/funis", { method: "POST", body: { nome, etapas: etapas.split("\n").map((x) => x.trim()).filter(Boolean) } })
      .then((r: any) => onOk(r.id)).catch((e) => { alert(e.message); setSalvando(false); });
  };
  return (
    <Modal titulo="Novo funil" onClose={onClose}>
      <label className="text-xs font-medium text-slate-500">Nome</label>
      <input className="inp mb-4 mt-1 w-full" autoFocus placeholder="Ex.: Graduação, Eventos, Reativação…" value={nome} onChange={(e) => setNome(e.target.value)} />
      <label className="text-xs font-medium text-slate-500">Etapas (uma por linha, na ordem)</label>
      <textarea className="inp mb-1 mt-1 h-36 w-full font-mono text-sm" value={etapas} onChange={(e) => setEtapas(e.target.value)} />
      <p className="mb-4 text-[11px] text-slate-400">Etapas que começam com "Vendid" viram coluna de ganho. Dá para mudar tudo depois.</p>
      <div className="flex justify-end gap-2">
        <button className="btn-s" onClick={onClose}>Cancelar</button>
        <button className="btn-p" disabled={!nome.trim() || salvando} onClick={criar}>Criar funil</button>
      </div>
    </Modal>
  );
}
