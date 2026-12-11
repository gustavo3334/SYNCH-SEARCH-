// Envio de e-mail (código para trocar a senha) por API HTTP, sem dependências.
// Configure no servidor (Render > Environment):
//   BREVO_API_KEY   chave da Brevo (grátis, 300 e-mails/dia; basta confirmar o e-mail remetente), ou
//   RESEND_API_KEY  chave da Resend (precisa de domínio próprio para mandar para qualquer pessoa)
//   MAIL_FROM       remetente, ex.: "Elite Company <contato@seudominio.com>" ou só o e-mail
const parseFrom = (raw) => {
  const s = String(raw || '').trim();
  const m = s.match(/^(.*)<([^>]+)>$/);
  return m ? { name: m[1].trim().replace(/^"|"$/g, '') || undefined, email: m[2].trim() } : { email: s };
};

export function mailProvider() {
  if (!process.env.MAIL_FROM) return null;
  if (process.env.BREVO_API_KEY) return 'brevo';
  if (process.env.RESEND_API_KEY) return 'resend';
  return null;
}
export const mailEnabled = () => Boolean(mailProvider());

let outbox = null; // nos testes, guarda os e-mails em vez de enviar
export function captureMail() { outbox = []; return outbox; }

export async function sendMail({ to, subject, text, html }) {
  if (outbox) { outbox.push({ to, subject, text, html }); return; }
  const provider = mailProvider();
  if (!provider) throw new Error('O envio de e-mail não está configurado no servidor.');
  const from = parseFrom(process.env.MAIL_FROM);
  let res;
  try {
    if (provider === 'brevo') {
      res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: from, to: [{ email: to }], subject, textContent: text, htmlContent: html }),
        signal: AbortSignal.timeout(15000),
      });
    } else {
      res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: from.name ? `${from.name} <${from.email}>` : from.email, to: [to], subject, text, html }),
        signal: AbortSignal.timeout(15000),
      });
    }
  } catch { throw new Error('Não foi possível enviar o e-mail agora. Tente de novo em instantes.'); }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error(`[mail] ${provider} respondeu ${res.status}: ${body.slice(0, 300)}`);
    throw new Error('O serviço de e-mail recusou o envio. Confira a chave e o remetente nas configurações do servidor.');
  }
}
