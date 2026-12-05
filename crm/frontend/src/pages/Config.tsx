import { useEffect, useState } from "react";
import { api } from "../api";
import { Cabecalho, useApp } from "../App";
import { RefreshCw, Settings } from "lucide-react";
import { Badge, dt, n } from "../ui";

export default function Config() {
  const { meta, recarregarMeta, usuario } = useApp();
  const [sync, setSync] = useState<any>(null);
  const carregarSync = () => api("/sync").then(setSync);
  useEffect(() => { carregarSync(); const t = setInterval(carregarSync, 5000); return () => clearInterval(t); }, []);
  if (!usuario.admin) return <div className="p-6 text-sm">Só administradores.</div>;

  const funil = (id: number, body: any) => api(`/config/funis/${id}`, { method: "PATCH", body }).then(recarregarMeta);
  const vend = (id: number, body: any) => api(`/config/vendedores/${id}`, { method: "PATCH", body }).then(recarregarMeta);

  return (
    <div>
      <Cabecalho titulo="Configurações" icone={<Settings size={20} />} sub="Funis, equipe e sincronização com a Exact" />
      <div className="stagger grid gap-5 px-6 pb-10 pt-5 lg:px-8 xl:grid-cols-2">
        <div className="card overflow-hidden">
          <div className="p-5"><h3 className="font-semibold text-ink">Funis</h3>
            <p className="text-xs text-slate-500"><b>Paralelo</b> (transição): a Exact continua sendo usada e o CRM tem a própria etapa. Mover no CRM não altera a Exact; se o lead for movido na Exact depois, o CRM acompanha. <b>Nativo</b>: o CRM manda sozinho e ignora os movimentos feitos na Exact (a Exact só traz leads novos).</p></div>
          <table className="w-full"><thead><tr><th className="th">Funil</th><th className="th text-right">Leads</th><th className="th">Modo</th></tr></thead>
            <tbody>{meta.funis.map((f) => (
              <tr key={f.id} className="hover:bg-brand-50/40"><td className="td">{f.nome.trim()} {!f.ativo && <Badge>inativo</Badge>}</td><td className="td text-right tabular-nums">{n(f.leads)}</td>
                <td className="td"><select className="inp" value={f.modo} onChange={(e) => {
                  if (e.target.value === "nativo" && !confirm(`Passar "${f.nome.trim()}" para NATIVO? A partir daí, movimentos feitos na Exact deixam de mudar a etapa no CRM para leads que já existem.`)) return;
                  funil(f.id, { modo: e.target.value });
                }}><option value="espelho">Paralelo (Exact + CRM)</option><option value="nativo">Nativo (só CRM)</option></select></td></tr>
            ))}</tbody></table>
        </div>

        <div className="card overflow-hidden">
          <div className="p-5"><h3 className="font-semibold text-ink">Equipe</h3><p className="text-xs text-slate-500">Ligue cada usuário da Exact ao login do Hub/CRM e defina o papel (aparece nos relatórios e filtros).</p></div>
          <table className="w-full"><thead><tr><th className="th">Exact</th><th className="th">Papel</th><th className="th">Login</th></tr></thead>
            <tbody>{meta.vendedores.filter((v) => v.ativo).map((v) => (
              <tr key={v.id} className="hover:bg-brand-50/40"><td className="td"><div className="font-medium">{v.nome}</div><div className="text-xs text-slate-500">{v.email}</div></td>
                <td className="td"><select className="inp" value={v.papel} onChange={(e) => vend(v.id, { papel: e.target.value })}>
                  {["sdr", "consultora", "ia", "gestao", "outro"].map((p) => <option key={p} value={p}>{p}</option>)}</select></td>
                <td className="td"><select className="inp" value={v.user_id || ""} onChange={(e) => vend(v.id, { user_id: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">—</option>{meta.usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select></td></tr>
            ))}</tbody></table>
        </div>

        <div className="card p-5 xl:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <div><h3 className="font-semibold text-ink">Sincronização com a Exact</h3><p className="text-xs text-slate-500">Automática a cada 10 minutos. {sync?.rodando && <b className="inline-flex items-center gap-1 text-brand-600"><RefreshCw size={12} className="animate-spin" />Rodando agora…</b>}</p></div>
            <div className="flex gap-2">
              <button className="btn-s" disabled={sync?.rodando} onClick={() => api("/sync", { method: "POST" }).then(carregarSync)}>Sincronizar agora</button>
              <button className="btn-s" disabled={sync?.rodando} onClick={() => confirm("Recarregar TUDO da Exact? Leva alguns minutos.") && api("/sync", { method: "POST", params: { carga: true } }).then(carregarSync)}>Carga completa</button>
            </div>
          </div>
          <table className="w-full"><thead><tr>{["Recurso", "Status", "Itens", "Última vez", "Erro"].map((c) => <th key={c} className="th">{c}</th>)}</tr></thead>
            <tbody>{(sync?.estados || []).map((s: any) => (
              <tr key={s.recurso}><td className="td font-medium">{s.recurso}</td><td className="td">{s.ok === null ? <Badge cor="blue">rodando</Badge> : s.ok ? <Badge cor="green">ok</Badge> : <Badge cor="red">erro</Badge>}</td>
                <td className="td tabular-nums">{n(s.itens)}</td><td className="td">{dt(s.ultimo_fim || s.ultimo_inicio)}</td><td className="td max-w-md truncate text-xs text-red-600" title={s.erro}>{s.erro}</td></tr>
            ))}</tbody></table>
        </div>
      </div>
    </div>
  );
}
