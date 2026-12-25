// Envia os e-mails do Synch Search (códigos de senha) pelo Gmail do dono.
// Segredo: GMAIL_APP_PASSWORD (senha de app do Google). Opcional: GMAIL_USER.
import nodemailer from "npm:nodemailer@6.9.16";

const pass = () => (Deno.env.get("GMAIL_APP_PASSWORD") || "").replace(/\s+/g, "");
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Só quem tem a chave secreta do projeto envia: a chave recebida precisa abrir o bucket privado.
async function allowed(key: string) {
  if (!key) return false;
  const headers: Record<string, string> = { apikey: key };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/storage/v1/bucket/synch-dados`, { headers });
  await r.body?.cancel();
  return r.ok;
}

Deno.serve(async (req: Request) => {
  if (req.method === "GET") return json({ ready: pass().length === 16 });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!(await allowed(req.headers.get("apikey") || ""))) return json({ error: "unauthorized" }, 401);
  if (!pass()) return json({ error: "not_configured" }, 503);
  const m = await req.json().catch(() => null);
  if (!m?.to || !m?.subject || !m?.from?.email) return json({ error: "invalid" }, 400);
  const user = Deno.env.get("GMAIL_USER") || m.from.email;
  try {
    const t = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass: pass() }, connectionTimeout: 10000 });
    await t.sendMail({ from: { name: String(m.from.name || ""), address: user }, to: String(m.to), subject: String(m.subject), text: m.text, html: m.html });
    return json({ ok: true });
  } catch (e) {
    const code = (e as { code?: string }).code || "ERR";
    console.error("[enviar-email]", code, (e as Error).message);
    return json({ error: code }, 502);
  }
});
