import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Cabecalho, useApp } from "../App";
import { Badge, Erro, hojeISO, Spinner, TIPO_REUNIAO } from "../ui";

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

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

  return (
    <div>
      <Cabecalho titulo="Agenda de reuniões" sub={d ? `${d.itens.length} reuniões` : ""}>
        <button className="btn-s" onClick={() => { setDe(hojeISO(-7)); setAte(hojeISO(-1)); }}>Semana passada</button>
        <button className="btn-s" onClick={() => { setDe(hojeISO()); setAte(hojeISO()); }}>Hoje</button>
        <button className="btn-s" onClick={() => { setDe(hojeISO()); setAte(hojeISO(6)); }}>Próximos 7 dias</button>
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
      {!d ? <Spinner /> : (
        <div className="space-y-5 p-6">
          {Object.keys(porDia).length === 0 && <div className="text-sm text-slate-400">Nenhuma reunião no período</div>}
          {Object.entries(porDia).map(([dia, rs]) => (
            <div key={dia}>
              <h3 className="mb-2 text-sm font-semibold capitalize text-slate-600">{DIAS[new Date(dia + "T12:00").getDay()]}, {dia.slice(8, 10)}/{dia.slice(5, 7)} <span className="font-normal text-slate-400">· {rs.length}</span></h3>
              <div className="card divide-y divide-slate-100">
                {rs.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                    <div className="w-14 font-semibold tabular-nums">{r.inicio.slice(11, 16)}</div>
                    <div className="min-w-0 flex-1">
                      <Link to={`/leads/${r.lead_id}`} className="font-medium hover:text-indigo-600">{r.lead_nome}</Link>
                      <div className="truncate text-xs text-slate-500">{r.curso} · {r.telefone1}</div>
                    </div>
                    <div className="w-40 text-xs text-slate-600">{r.consultora_nome}<div className="text-slate-400">agendou: {r.sdr_nome || "—"}</div></div>
                    <div className="flex w-44 flex-wrap justify-end gap-1">
                      <Badge cor={TIPO_REUNIAO[r.tipo]?.[1]}>{TIPO_REUNIAO[r.tipo]?.[0] || r.tipo}</Badge>
                      {r.confirmado_em && r.tipo === "Vigente" && <Badge cor="green">confirmou</Badge>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
