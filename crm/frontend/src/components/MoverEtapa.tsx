import { useState } from "react";
import { Trophy, XCircle } from "../icons";
import { useApp } from "../App";
import { Modal } from "../ui";

export const DESCARTE = "Descartado";

/** Etapas do funil na ordem do pipeline, com a coluna de perda no fim. */
export function etapasDoFunil(meta: ReturnType<typeof useApp>["meta"], funilId: number) {
  const lista = meta.etapas.filter((e) => e.funil_id === funilId && e.ativo).map((e) => ({ nome: e.nome.trim(), tipo: e.tipo }));
  if (!lista.some((e) => e.nome === DESCARTE)) lista.push({ nome: DESCARTE, tipo: "perdido" });
  return lista;
}

/** Pede o que falta para mover para ganho (valor) ou perda (motivo). */
export function ConfirmarEtapa({ etapa, tipo, nome, valorAtual, onClose, onOk }: {
  etapa: string; tipo: string; nome: string; valorAtual?: number | null;
  onClose: () => void; onOk: (extra: { motivo?: string; valor?: number }) => void;
}) {
  const { meta } = useApp();
  const [motivo, setMotivo] = useState("");
  const [outro, setOutro] = useState("");
  const [valor, setValor] = useState(valorAtual ? String(valorAtual) : "");
  const motivoFinal = motivo === "__outro" ? outro.trim() : motivo;
  if (tipo === "ganho") {
    return (
      <Modal titulo="Registrar ganho" onClose={onClose}>
        <div className="mb-4 flex items-center gap-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
          <Trophy size={20} className="shrink-0" /><span><b>{nome}</b> vai para <b>{etapa}</b>.</span>
        </div>
        <label className="text-xs font-medium text-slate-500">Valor do contrato (opcional)</label>
        <input className="inp mb-5 mt-1 w-full" type="number" min={0} step="0.01" placeholder="Ex.: 4990" value={valor} onChange={(e) => setValor(e.target.value)} autoFocus />
        <div className="flex justify-end gap-2">
          <button className="btn-s" onClick={onClose}>Cancelar</button>
          <button className="btn-p" onClick={() => onOk({ valor: valor ? Number(valor) : undefined })}>Confirmar ganho</button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal titulo="Registrar perda" onClose={onClose}>
      <div className="mb-4 flex items-center gap-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">
        <XCircle size={20} className="shrink-0" /><span><b>{nome}</b> vai para <b>{etapa}</b>. Qual o motivo?</span>
      </div>
      <div className="mb-3 grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
        {[...meta.motivos.map((m) => m.nome), "__outro"].map((m) => (
          <button key={m} onClick={() => setMotivo(m)}
            className={`rounded-xl border-2 px-3 py-2 text-left text-xs font-medium transition ${motivo === m ? "border-red-400 bg-red-50 text-red-700" : "border-slate-200 text-slate-600 hover:border-slate-300"}`}>
            {m === "__outro" ? "Outro motivo…" : m}
          </button>
        ))}
      </div>
      {motivo === "__outro" && <input className="inp mb-3 w-full animate-pop" placeholder="Descreva o motivo" value={outro} onChange={(e) => setOutro(e.target.value)} autoFocus />}
      <div className="mt-2 flex justify-end gap-2">
        <button className="btn-s" onClick={onClose}>Cancelar</button>
        <button className="btn-p !bg-none !bg-red-600 hover:!bg-red-700" disabled={!motivoFinal} onClick={() => onOk({ motivo: motivoFinal })}>Confirmar perda</button>
      </div>
    </Modal>
  );
}
