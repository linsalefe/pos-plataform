import { useState } from "react";
import { ArrowRight, CalendarCheck2, LineChart, Lock, Mail, MessageCircle } from "../icons";
import { api, setToken, Usuario } from "../api";

export default function Login({ onEntrar }: { onEntrar: (u: Usuario) => void }) {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [indo, setIndo] = useState(false);
  const [tremer, setTremer] = useState(0);
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault(); setErro(""); setIndo(true);
    try {
      const r = await api<{ token: string; usuario: Usuario }>("/auth/login", { method: "POST", body: { email, senha } });
      setToken(r.token); onEntrar(r.usuario);
    } catch (e: any) { setErro(e.message); setTremer((x) => x + 1); } finally { setIndo(false); }
  };
  return (
    <div className="grid min-h-screen bg-paper lg:grid-cols-[1.1fr_1fr]">
      {/* lado da marca */}
      <div className="relative hidden overflow-hidden bg-brand-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute inset-0 opacity-[0.06] [background-image:linear-gradient(white_1px,transparent_1px),linear-gradient(90deg,white_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_at_30%_40%,black,transparent_75%)]" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-accent-500" />

        <img src="/logo-cenat-branca.png" alt="CENAT" className="relative h-10 w-auto animate-rise self-start" />

        <div className="relative max-w-md">
          <div className="animate-rise text-xs font-semibold uppercase tracking-[0.2em] text-accent-400 [animation-delay:.1s]">CRM Comercial</div>
          <h1 className="mt-3 animate-rise text-4xl font-semibold leading-tight tracking-tight [animation-delay:.18s]">
            Cada lead, cada conversa e cada contrato em um só lugar.
          </h1>
          <p className="mt-4 animate-rise text-base text-white/70 [animation-delay:.26s]">
            Integrado ao Hub, à NAT e à Exact. Sem planilha paralela.
          </p>
          <div className="mt-10 space-y-3">
            {[[LineChart, "Indicadores do time em tempo real"], [MessageCircle, "Conversa do WhatsApp na ficha do lead"], [CalendarCheck2, "Agenda, no-show e comparecimento"]].map(([Ic, t]: any, i) => (
              <div key={t} className="flex animate-rise items-center gap-3 text-sm text-white/85" style={{ animationDelay: `${0.36 + i * 0.08}s` }}>
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-white/[0.07] ring-1 ring-white/10"><Ic size={18} weight="duotone" className="text-accent-400" /></span>{t}
              </div>
            ))}
          </div>
        </div>

        <div className="relative text-xs text-white/40">CENAT · Centro Educacional Novas Abordagens em Saúde Mental</div>
      </div>

      {/* formulário */}
      <div className="flex items-center justify-center p-6">
        <form key={tremer} onSubmit={enviar} className={`w-full max-w-sm animate-page-in ${tremer ? "[animation:shake_.4s]" : ""}`}>
          <img src="/logo-cenat.png" alt="CENAT" className="mb-10 h-9 w-auto lg:hidden dark:hidden" /><img src="/logo-cenat-branca.png" alt="CENAT" className="mb-10 hidden h-9 w-auto dark:block lg:!hidden" />
          <h2 className="text-2xl font-semibold tracking-tight text-ink">Bem-vindo de volta</h2>
          <p className="mt-1 text-sm text-slate-500">Entre com o mesmo e-mail e senha do Hub.</p>

          <label className="mt-8 block text-xs font-semibold text-slate-600">E-mail</label>
          <div className="relative mt-1.5">
            <Mail size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="inp w-full py-2.5 pl-9" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required placeholder="voce@cenat..." />
          </div>
          <label className="mt-4 block text-xs font-semibold text-slate-600">Senha</label>
          <div className="relative mt-1.5">
            <Lock size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="inp w-full py-2.5 pl-9" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required placeholder="••••••••" />
          </div>
          {erro && <div className="mt-3 animate-pop rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div>}
          <button className="btn-p group mt-6 w-full justify-center py-2.5 text-[15px]" disabled={indo}>
            {indo ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />Entrando…</> :
              <>Entrar <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" /></>}
          </button>
        </form>
      </div>
      <style>{`@keyframes shake{10%,90%{transform:translateX(-1px)}20%,80%{transform:translateX(3px)}30%,50%,70%{transform:translateX(-6px)}40%,60%{transform:translateX(6px)}}`}</style>
    </div>
  );
}
