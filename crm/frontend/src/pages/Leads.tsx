import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { Cabecalho, useApp } from "../App";
import { Badge, desde, dt, Erro, n, Spinner } from "../ui";

export default function Leads() {
  const { meta } = useApp();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const f = Object.fromEntries(sp.entries());
  const [q, setQ] = useState(f.q || "");
  const [d, setD] = useState<any>(null);
  const [erro, setErro] = useState("");
  const set = (k: string, v: string) => { const x = new URLSearchParams(sp); v ? x.set(k, v) : x.delete(k); if (k !== "pagina") x.delete("pagina"); setSp(x); };

  useEffect(() => { setErro(""); api("/leads", { params: { ...f, por: 50 } }).then(setD).catch((e) => setErro(e.message)); }, [sp]);
  useEffect(() => { const t = setTimeout(() => q !== (f.q || "") && set("q", q), 400); return () => clearTimeout(t); }, [q]);

  const etapas = meta.etapas.filter((e) => String(e.funil_id) === f.funil_id && e.ativo);
  const pagina = Number(f.pagina || 1);
  const paginas = d ? Math.max(1, Math.ceil(d.total / 50)) : 1;

  return (
    <div>
      <Cabecalho titulo="Leads" sub={d ? `${n(d.total)} leads` : ""}>
        <input className="inp w-64" placeholder="Nome, telefone ou id…" value={q} onChange={(e) => setQ(e.target.value)} />
      </Cabecalho>
      <div className="flex flex-wrap gap-2 px-6 pt-4">
        <select className="inp" value={f.funil_id || ""} onChange={(e) => { const x = new URLSearchParams(sp); e.target.value ? x.set("funil_id", e.target.value) : x.delete("funil_id"); x.delete("etapa"); x.delete("pagina"); setSp(x); }}>
          <option value="">Todos os funis</option>
          {meta.funis.map((x) => <option key={x.id} value={x.id}>{x.nome.trim()}</option>)}
        </select>
        {etapas.length > 0 && <select className="inp" value={f.etapa || ""} onChange={(e) => set("etapa", e.target.value)}>
          <option value="">Todas as etapas</option>
          {etapas.map((e) => <option key={e.id} value={e.nome}>{e.nome.trim()}</option>)}
        </select>}
        <select className="inp max-w-56" value={f.curso || ""} onChange={(e) => set("curso", e.target.value)}>
          <option value="">Todos os cursos</option>
          {meta.cursos.map((c) => <option key={c.sub_origem} value={c.sub_origem}>{c.nome}</option>)}
        </select>
        <select className="inp max-w-48" value={f.origem || ""} onChange={(e) => set("origem", e.target.value)}>
          <option value="">Todas as origens</option>
          {meta.origens.map((o) => <option key={o.origem} value={o.origem}>{o.origem}</option>)}
        </select>
        <select className="inp" value={f.responsavel || ""} onChange={(e) => set("responsavel", e.target.value)}>
          <option value="">Qualquer responsável</option>
          {meta.usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
        </select>
        <span className="self-center text-xs text-slate-500">Entrada de</span>
        <input type="date" className="inp" value={f.de || ""} onChange={(e) => set("de", e.target.value)} />
        <span className="self-center text-xs text-slate-500">até</span>
        <input type="date" className="inp" value={f.ate || ""} onChange={(e) => set("ate", e.target.value)} />
        <select className="inp" value={f.ordem || "recentes"} onChange={(e) => set("ordem", e.target.value)}>
          <option value="recentes">Mais recentes</option><option value="atualizados">Atualizados</option>
          <option value="parados">Parados há mais tempo</option><option value="nome">Nome</option>
        </select>
      </div>
      {erro && <Erro msg={erro} />}
      {!d ? <Spinner /> : (
        <div className="p-6">
          <div className="card overflow-x-auto">
            <table className="w-full">
              <thead><tr>{["Lead", "Curso", "Funil / etapa", "SDR", "Responsável", "Entrou", "Reunião"].map((c) => <th key={c} className="th">{c}</th>)}</tr></thead>
              <tbody>
                {d.itens.map((l: any) => (
                  <tr key={l.id} className="cursor-pointer hover:bg-indigo-50/50" onClick={() => nav(`/leads/${l.id}`)}>
                    <td className="td"><div className="font-medium">{l.nome}</div><div className="text-xs text-slate-500">{l.telefone1}</div></td>
                    <td className="td max-w-56 truncate">{l.curso}</td>
                    <td className="td"><div className="text-xs text-slate-500">{l.funil?.trim()}</div><div>{l.etapa?.trim()} <span className="text-xs text-slate-400">· {desde(l.etapa_desde)}</span></div></td>
                    <td className="td">{l.sdr_nome || "—"}</td>
                    <td className="td">{l.responsavel || "—"}</td>
                    <td className="td whitespace-nowrap">{dt(l.registrado_em)}</td>
                    <td className="td">{l.reuniao_vigente ? <Badge cor="blue">{dt(l.reuniao_vigente)}</Badge> : "—"}</td>
                  </tr>
                ))}
                {d.itens.length === 0 && <tr><td className="td text-slate-400" colSpan={7}>Nenhum lead com esses filtros</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center justify-end gap-2 text-sm">
            <button className="btn-s" disabled={pagina <= 1} onClick={() => set("pagina", String(pagina - 1))}>‹ Anterior</button>
            <span className="text-slate-500">Página {pagina} de {paginas}</span>
            <button className="btn-s" disabled={pagina >= paginas} onClick={() => set("pagina", String(pagina + 1))}>Próxima ›</button>
          </div>
        </div>
      )}
    </div>
  );
}
