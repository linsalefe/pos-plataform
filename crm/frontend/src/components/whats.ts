import { api } from "../api";

/** Abre a conversa do lead no Hub; sem conversa lá ainda, cai no WhatsApp direto.
 *  A aba abre já no clique (antes do await), senão o navegador bloqueia o pop-up. */
export function abrirWhats(leadId: number, fone55: string) {
  const aba = window.open("about:blank", "_blank");
  api(`/leads/${leadId}/hub`)
    .then((r: any) => r.url || `https://wa.me/${fone55}`)
    .catch(() => `https://wa.me/${fone55}`)
    .then((url) => { if (aba) aba.location.href = url; else window.open(url, "_blank"); });
}
