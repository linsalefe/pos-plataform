import { useState } from "react";
import { api, setToken, Usuario } from "../api";

export default function Login({ onEntrar }: { onEntrar: (u: Usuario) => void }) {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [indo, setIndo] = useState(false);
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault(); setErro(""); setIndo(true);
    try {
      const r = await api<{ token: string; usuario: Usuario }>("/auth/login", { method: "POST", body: { email, senha } });
      setToken(r.token); onEntrar(r.usuario);
    } catch (e: any) { setErro(e.message); } finally { setIndo(false); }
  };
  return (
    <div className="grid min-h-screen place-items-center bg-gradient-to-br from-slate-900 to-indigo-900 p-4">
      <form onSubmit={enviar} className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-lg font-bold text-white">C</div>
          <div><div className="font-semibold">CRM CENAT</div><div className="text-xs text-slate-500">Entre com o mesmo login do Hub</div></div>
        </div>
        <label className="text-xs font-medium text-slate-600">E-mail</label>
        <input className="inp mb-3 mt-1 w-full" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required />
        <label className="text-xs font-medium text-slate-600">Senha</label>
        <input className="inp mb-4 mt-1 w-full" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
        {erro && <div className="mb-3 text-sm text-red-600">{erro}</div>}
        <button className="btn-p w-full justify-center py-2" disabled={indo}>{indo ? "Entrando…" : "Entrar"}</button>
      </form>
    </div>
  );
}
