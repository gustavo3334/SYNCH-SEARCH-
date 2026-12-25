// Envio de e-mail pela função do Supabase.
import { test } from 'node:test';
import assert from 'node:assert/strict';
delete process.env.BREVO_API_KEY; delete process.env.RESEND_API_KEY;
Object.assign(process.env, { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_KEY: 'sb_secret_teste', MAIL_FROM: 'Synch Search <a@gmail.com>' });
const { refreshMail, mailProvider, sendMail } = await import('../mailer.js');

test('Supabase: só liga com a senha de app cadastrada e manda pelo Gmail', async () => {
  const calls = [];
  let status = 200;
  globalThis.fetch = async (url, o = {}) => { calls.push({ url, o }); return o.method === 'POST' ? new Response('{}', { status }) : Response.json({ ready: true }); };
  assert.equal(mailProvider(), null);
  assert.equal(await refreshMail(), true);
  assert.equal(mailProvider(), 'supabase');
  await sendMail({ to: 'b@b.com', subject: 's', text: 't', html: 'h' });
  const p = calls.at(-1);
  assert.equal(p.url, 'https://x.supabase.co/functions/v1/enviar-email');
  assert.equal(p.o.headers.apikey, 'sb_secret_teste');
  assert.deepEqual(JSON.parse(p.o.body).from, { name: 'Synch Search', email: 'a@gmail.com' });
  status = 502;
  await assert.rejects(sendMail({ to: 'b@b.com', subject: 's' }), /recusou/);
});
