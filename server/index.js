import express from 'express';
import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { db, gdb, getSetting, setSetting, getGlobal, setGlobal, listAccounts, migrateSingleTenant, isMemory } from './db.js';
import { withAccount } from './tenant.js';
import { NICHES, NICHE_BY_ID } from './niches.js';
import { startSearch, getJob, cancelSearch, rescoreBusiness, rescoreAll, phoneFilter, phoneFilterSql, phoneKindSql } from './jobs.js';
import { rowToLead, STATUSES, STATUS_IDS } from './leads.js';
import { buildApproach, VARIANTS } from './approach.js';
import { auditWebsite, withPageSpeed } from './audit.js';
import { PRIOR, FEATURE_INFO, FEATURE_GROUPS, currentWeights, trainFromOutcomes, MIN_EXAMPLES, TRAIN_SQL } from './scoring.js';
import { testGoogleKey } from './sources/google.js';
import { rfbStatus, startRfbImport, cancelRfbImport, latestMonth, UFS } from './sources/rfb.js';
import { bus, waStatus, connectWhatsApp, disconnectWhatsApp, hasSession, migrateLegacyWaAuth } from './whatsapp.js';
import { aiReady, testGeminiKey, DEFAULT_BRIEF, defaultBriefFor, aiModel, probeModels, LOSS_REASONS, LOSS_REASON_IDS, draftProposal, draftFirstMessage, friendlyError } from './agent.js';
import { suggestCities, warmCities } from './cities.js';
import { TEMPLATES, templatesFor, photosFor, googlePhotoUri, siteData, renderSite, isTemplate, asThumb } from './sites.js';
import { aiInfo, sendFromApp, setAi, listMessages, aiSummary, answerAll, ignoredNumbers, sweepSilent } from './conversations.js';
import * as auth from './auth.js';
import { addDnc, removeDnc, listDnc } from './dnc.js';
import { sendStats, limits as sendLimits, DEFAULT_LIMITS, recordSend } from './guard.js';
import { agendaConfig, DEFAULT_AGENDA, offerSlots, humanSlot, bookMeeting, setMeetingStatus, upcomingMeetings, meetingsFor, googleCalendarUrl, icsFeed, isSlotFree } from './schedule.js';
import { runCadence, cadenceConfig, createPostSaleTasks, dueTasks, tasksFor, completeTask, dueFollowups, fillTemplate } from './cadence.js';
import { DEFAULT_CADENCE } from './cadence-config.js';
import { chooseVariant, variantStats } from './variants.js';
import { publicBase } from './public.js';
import { renderProposal, fallbackDraft } from './proposal.js';
import { listAlerts, unseenCount, markSeen, runDailyScans, scanNewCompanies } from './alerts.js';
import { dashboard, lookalike } from './stats.js';
import { presence, enrichLead, businessType, snapshotsFor, BUSINESS_TYPES } from './marketing.js';
import { buildRaiox, renderRaiox, renderReport, takeSnapshot, runMonthlyReports, linkFor } from './reports.js';
import { cases, cleanCases } from './agency.js';
import { notifyOwner } from './conversations.js';
import { startBackups } from './backup.js';
import { startCloudSync, cloudStatus } from './cloud.js';
import { listAutoSearches, createAutoSearch, updateAutoSearch, deleteAutoSearch, runAutoSearch, runDueAutoSearches, collectAutoResults } from './autosearch.js';
import { addAlert } from './alerts.js';
import { refreshMail } from './mailer.js';
import { classifyPhone } from './scoring.js';
import { brandFor, brandBySlug, updateBrand, setLogo, logoOf, setSlug, ensureSlugs, migrateDesign, migrateDesignV3, platformName, showBy, companyName, FONTS, contrast } from './brand.js';

// ---------- primeiro uso / migração da versão de conta única ----------
auth.seedIfEmpty({ accounts: 3 });
ensureSlugs();
migrateDesign(); migrateDesignV3();
{
  const first = listAccounts()[0];
  if (first) {
    if (migrateSingleTenant(first.id)) console.log(`Dados da versão anterior movidos para a conta "${first.name}".`);
    if (migrateLegacyWaAuth(first.id)) console.log(`Sessão do WhatsApp da versão anterior agora é da conta "${first.name}".`);
  }
}

const app = express();
app.set('trust proxy', 1); // atrás do proxy HTTPS do Render
app.get('/healthz', (req, res) => res.json({ ok: true }));
app.set('trust proxy', 'loopback');
app.use(express.json({ limit: '800kb' })); // o logo chega em base64
// Dados de leads mudam o tempo todo: nunca deixar o navegador servir resposta velha.
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const who = (req) => req.user?.name || null;
const isAdmin = (req) => req.user?.role === 'admin';
const accountName = (id) => gdb.prepare('SELECT name FROM accounts WHERE id = ?').get(id)?.name || null;

// ---------- login ----------
const ipOf = (req) => req.ip || req.socket.remoteAddress || '?';

app.post('/api/auth/login', (req, res) => {
  const ip = ipOf(req);
  const wait = auth.loginBlocked(ip);
  if (wait) return bad(res, `Muitas tentativas. Tente de novo em ${wait} s.`, 429);
  const r = auth.login(req.body?.username, req.body?.password);
  if (!r) { auth.loginFailed(ip); return bad(res, 'Usuário, e-mail ou senha incorretos.', 401); }
  auth.loginOk(ip);
  res.set('Set-Cookie', auth.sessionCookie(r.token, { secure: req.secure }));
  res.json({ ok: true, user: r.user });
});

// Criar conta pela tela de login: aberta, com limite por hora. O admin pode fechar.
const signupHits = new Map();
app.get('/api/auth/options', (req, res) => res.json({ signup: auth.signupOpen() }));
app.post('/api/auth/signup', (req, res) => {
  const ip = ipOf(req);
  const recent = (signupHits.get(ip) || []).filter((t) => Date.now() - t < 3600e3);
  if (recent.length >= 20) return bad(res, 'Muitas contas criadas agora há pouco. Tente de novo mais tarde.', 429);
  try {
    const r = auth.signUp(req.body || {});
    signupHits.set(ip, [...recent, Date.now()]);
    res.set('Set-Cookie', auth.sessionCookie(r.token, { secure: req.secure }));
    res.json({ ok: true, user: r.user });
  } catch (e) { bad(res, e.message); }
});

app.post('/api/auth/logout', (req, res) => {
  const token = auth.parseCookies(req.get('cookie'))[auth.COOKIE];
  if (token) auth.logout(token);
  res.set('Set-Cookie', auth.sessionCookie('', { clear: true, secure: req.secure }));
  res.json({ ok: true });
});

// ---------- marca (pública: a tela de login já precisa se vestir com a marca do cliente) ----------
// ?c=<endereço da conta> escolhe o cliente; sem isso, usa a conta da sessão, se houver.
app.get('/api/brand', (req, res) => {
  if (req.query.c) {
    const b = brandBySlug(req.query.c);
    return b ? res.json(b) : res.status(404).json({ ...brandFor(null), error: 'Endereço de conta não encontrado.' });
  }
  const s = auth.sessionFor(auth.parseCookies(req.get('cookie'))[auth.COOKIE]);
  res.json(brandFor(s?.accountId ?? null));
});
app.get('/brand/:id/logo', (req, res) => {
  const logo = logoOf(req.params.id);
  if (!logo) return res.status(404).send('Sem logo.');
  // SVG enviado por cliente: servido como imagem, sem permissão para rodar nada.
  res.set({ 'Content-Type': logo.mime, 'Cache-Control': 'public, max-age=86400', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'X-Content-Type-Options': 'nosniff' });
  res.send(logo.data);
});

// Tudo abaixo de /api exige login. A conta da sessão vira o contexto da requisição.
// "Esqueci minha senha": abertas, com limite por IP.
const forgotHits = new Map();
const forgotLimited = (ip) => {
  const now = Date.now();
  const list = (forgotHits.get(ip) || []).filter((t) => now - t < 3600e3);
  list.push(now); forgotHits.set(ip, list);
  return list.length > 10;
};
app.post('/api/auth/forgot', async (req, res) => {
  await refreshMail();
  if (!auth.emailCodesOn()) return bad(res, 'A recuperação por e-mail ainda não foi ativada. Peça ao administrador uma senha provisória.', 503);
  if (forgotLimited(ipOf(req))) return bad(res, 'Muitos pedidos. Tente de novo mais tarde.', 429);
  try { await auth.forgotPassword(req.body?.login); res.json({ ok: true, message: 'Se esse login tiver e-mail cadastrado, o código chega em instantes. Olhe também o spam.' }); }
  catch (e) { bad(res, e.message); }
});
app.post('/api/auth/reset', (req, res) => {
  const ip = ipOf(req);
  const wait = auth.loginBlocked(ip);
  if (wait) return bad(res, `Muitas tentativas. Tente de novo em ${wait} s.`, 429);
  const userId = auth.userIdForLogin(req.body?.login);
  try {
    if (!userId) throw new Error('Código vencido ou inexistente. Peça um novo.');
    auth.resetPasswordWithCode(userId, req.body?.code, req.body?.next);
    auth.loginOk(ip);
    res.json({ ok: true });
  } catch (e) { if (/incorreto|vencido/.test(e.message)) auth.loginFailed(ip); bad(res, e.message); }
});

const OPEN_WHEN_MUST_CHANGE = new Set(['/auth/me', '/auth/password', '/auth/logout', '/auth/email', '/auth/email/code']);
const ensuredSellers = new Set();
app.use('/api', (req, res, next) => {
  const s = auth.sessionFor(auth.parseCookies(req.get('cookie'))[auth.COOKIE]);
  if (!s) return res.status(401).json({ error: 'Sua sessão expirou. Entre de novo.', auth: false });
  req.session = s;
  req.user = s.user;
  if (s.user.mustChange && !OPEN_WHEN_MUST_CHANGE.has(req.path)) return res.status(403).json({ error: 'Troque sua senha para continuar.', mustChange: true });
  if (s.accountId == null) {
    if (req.path.startsWith('/auth/') || req.path.startsWith('/admin/')) return next();
    return bad(res, 'Nenhuma conta ativa. Crie uma conta em Administração.', 409);
  }
  req.accountId = s.accountId;
  withAccount(s.accountId, () => {
    // Quem entra vira vendedor da conta (capacidade diária da fila de hoje).
    const key = `${s.accountId}:${s.user.name}`;
    if (!ensuredSellers.has(key)) { db.prepare('INSERT OR IGNORE INTO sellers(name) VALUES(?)').run(s.user.name); ensuredSellers.add(key); }
    next();
  });
});
const adminOnly = (req, res, next) => (isAdmin(req) ? next() : bad(res, 'Só o administrador pode fazer isso.', 403));

app.get('/api/auth/me', (req, res) => {
  const accounts = isAdmin(req) ? listAccounts() : listAccounts().filter((a) => a.id === req.user.accountId);
  res.json({ emailCodes: auth.emailCodesOn(), user: req.user, account: req.session.accountId ? { id: req.session.accountId, name: accountName(req.session.accountId) } : null, accounts, brand: brandFor(req.session.accountId) });
});
// Endereço público: no Render vem de RENDER_EXTERNAL_URL; em outro servidor, o sistema aprende
// sozinho com o primeiro acesso por HTTPS num domínio de verdade (sem campo para preencher).
app.use((req, res, next) => {
  try {
    if (!getSetting('publicUrl', '') && !process.env.RENDER_EXTERNAL_URL && req.protocol === 'https') {
      const host = String(req.get('host') || '');
      if (host && !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[)/.test(host) && /\.[a-z]{2,}(:\d+)?$/i.test(host)) setSetting('publicUrl', `https://${host}`);
    }
  } catch { /* não atrapalha a requisição */ }
  next();
});

// A própria pessoa troca o nome que aparece no sistema e nas mensagens.
app.post('/api/auth/profile', (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (name.length < 2) return bad(res, 'Escreva seu nome.');
  try { res.json(auth.updateUser(req.user.id, { name })); } catch (e) { bad(res, e.message); }
});
// Trocar a senha: com o e-mail ativado e cadastrado, exige o código enviado para o e-mail.
// Na primeira entrada (senha provisória) vale a senha provisória.
app.post('/api/auth/password/code', async (req, res) => {
  await refreshMail();
  if (!auth.emailCodesOn()) return bad(res, 'O envio de código por e-mail ainda não foi ativado no servidor.', 503);
  try { res.json(await auth.sendPasswordCode(req.user.id)); } catch (e) { bad(res, e.message); }
});
app.post('/api/auth/password', (req, res) => {
  try {
    if (req.body?.code) {
      auth.resetPasswordWithCode(req.user.id, req.body.code, req.body?.next);
      // a troca derruba as sessões; abre uma nova para quem acabou de trocar
      const r = auth.login(req.user.username, req.body.next);
      if (r) res.set('Set-Cookie', auth.sessionCookie(r.token, { secure: req.secure }));
      return res.json({ ok: true });
    }
    if (auth.emailCodesOn() && req.user.email && !req.user.mustChange) return bad(res, 'Para trocar a senha, peça o código no seu e-mail.');
    auth.changeOwnPassword(req.user.id, req.body?.current, req.body?.next); res.json({ ok: true });
  } catch (e) { bad(res, e.message); }
});
// E-mail do login: com o envio ativado, só grava depois de confirmar o código mandado para ele.
app.post('/api/auth/email/code', async (req, res) => {
  if (!auth.emailCodesOn()) return bad(res, 'O envio de código por e-mail ainda não foi ativado no servidor.', 503);
  try { res.json(await auth.sendEmailCode(req.user.id, req.body?.email)); } catch (e) { bad(res, e.message); }
});
app.post('/api/auth/email', (req, res) => {
  try {
    if (auth.emailCodesOn()) return res.json(auth.confirmEmail(req.user.id, req.body?.email, req.body?.code));
    res.json(auth.setEmailDirect(req.user.id, req.body?.email));
  } catch (e) { bad(res, e.message); }
});
app.post('/api/auth/account', adminOnly, (req, res) => {
  try { auth.switchAccount(req.session.token, req.body?.accountId); res.json({ ok: true }); } catch (e) { bad(res, e.message); }
});

// ---------- administração (só admin) ----------
app.get('/api/admin/overview', adminOnly, (req, res) => {
  const users = auth.listUsers();
  const accounts = listAccounts().map((a) => withAccount(a.id, () => ({
    ...a,
    active: Boolean(a.active),
    users: users.filter((u) => u.accountId === a.id),
    whatsapp: waStatus(),
    brand: brandFor(a.id),
    leads: db.prepare('SELECT COUNT(*) n FROM businesses').get().n,
    won: db.prepare(`SELECT COUNT(*) n FROM businesses WHERE status = 'ganho'`).get().n,
    contactedToday: db.prepare(`SELECT COUNT(*) n FROM send_log WHERE kind = 'first' AND date(at, 'localtime') = date('now', 'localtime')`).get().n,
  })));
  res.json({ accounts, admins: users.filter((u) => u.role === 'admin'), platformName: platformName(), showBy: showBy(), signupOpen: auth.signupOpen(), fonts: FONTS.map(({ id, label }) => ({ id, label })) });
});
app.post('/api/admin/accounts', adminOnly, (req, res) => { try { res.json(auth.createAccount(req.body?.name)); } catch (e) { bad(res, e.message); } });
app.patch('/api/admin/accounts/:id', adminOnly, (req, res) => {
  try {
    if (req.body?.name !== undefined) { auth.renameAccount(req.params.id, req.body.name); withAccount(Number(req.params.id), () => setSetting('company', String(req.body.name).trim().slice(0, 60))); }
    if (req.body?.active !== undefined) gdb.prepare('UPDATE accounts SET active = ? WHERE id = ?').run(req.body.active ? 1 : 0, Number(req.params.id));
    if (req.body?.slug !== undefined) setSlug(Number(req.params.id), req.body.slug);
    res.json({ ok: true });
  } catch (e) { bad(res, e.message); }
});
// Identidade visual do cliente (white label)
app.put('/api/admin/accounts/:id/brand', adminOnly, (req, res) => {
  const id = Number(req.params.id);
  try {
    const b = req.body || {};
    if (typeof b.name === 'string' && b.name.trim()) {
      // Um nome só por cliente: o da marca é também o nome da conta e o usado nas mensagens.
      withAccount(id, () => setSetting('company', b.name.trim().slice(0, 60)));
      auth.renameAccount(id, b.name);
    }
    res.json(updateBrand(id, { theme: b.theme, accent: b.accent, font: b.font, radius: b.radius }));
  } catch (e) { bad(res, e.message); }
});
app.post('/api/admin/accounts/:id/logo', adminOnly, (req, res) => {
  try { res.json(setLogo(Number(req.params.id), req.body?.dataUrl || null)); } catch (e) { bad(res, e.message); }
});
app.put('/api/admin/platform', adminOnly, (req, res) => {
  if (req.body?.name !== undefined) setGlobal('platformName', String(req.body.name || '').trim().slice(0, 40));
  if (typeof req.body?.showBy === 'boolean') setGlobal('platformShowBy', req.body.showBy);
  if (typeof req.body?.signupOpen === 'boolean') setGlobal('signupOpen', req.body.signupOpen);
  res.json({ platformName: platformName(), showBy: showBy() });
});
app.post('/api/admin/users', adminOnly, (req, res) => { try { res.json(auth.createUser(req.body || {})); } catch (e) { bad(res, e.message); } });
app.patch('/api/admin/users/:id', adminOnly, (req, res) => {
  if (Number(req.params.id) === req.user.id && req.body?.active === false) return bad(res, 'Você não pode desativar o próprio login.');
  try { res.json(auth.updateUser(req.params.id, req.body || {})); } catch (e) { bad(res, e.message); }
});
app.post('/api/admin/accounts/:id/whatsapp/disconnect', adminOnly, async (req, res) => {
  res.json(await withAccount(Number(req.params.id), () => disconnectWhatsApp({ logout: Boolean(req.body?.logout) })));
});

// ---------- lista de não contatar ----------
app.get('/api/dnc', (req, res) => res.json(listDnc()));
app.post('/api/dnc', (req, res) => {
  try { res.json(addDnc({ phone: req.body?.phone, cnpj: req.body?.cnpj, name: req.body?.name, reason: req.body?.reason || 'Adicionado manualmente', accountId: req.accountId, who: who(req) })); } catch (e) { bad(res, e.message); }
});
app.delete('/api/dnc/:id', adminOnly, (req, res) => { removeDnc(req.params.id); res.json({ ok: true }); });

// ---------- meta / configurações ----------
function modelSummary() {
  const m = getSetting('model', null);
  const labeled = db.prepare(`SELECT status, COUNT(*) n FROM businesses WHERE status IN ('ganho','perdido','reuniao','proposta') GROUP BY status`).all();
  const n = (s) => labeled.find((r) => r.status === s)?.n || 0;
  return { trained: Boolean(m?.weights), n: m?.n || 0, soft: m?.soft || 0, trainedAt: m?.trainedAt || null, accuracy: m?.accuracy ?? null, wins: n('ganho'), losses: n('perdido'), midway: n('reuniao') + n('proposta'), minExamples: MIN_EXAMPLES };
}

app.get('/api/meta', (req, res) => {
  const sellers = db.prepare('SELECT id, name, capacity FROM sellers ORDER BY name').all();
  res.json({
    me: req.user,
    account: { id: req.accountId, name: accountName(req.accountId) },
    brand: brandFor(req.accountId),
    accounts: isAdmin(req) ? listAccounts() : [],
    niches: NICHES.map(({ id, label, group, tier }) => ({ id, label, group, tier })),
    statuses: STATUSES,
    lossReasons: LOSS_REASONS,
    variants: Object.entries(VARIANTS).map(([id, label]) => ({ id, label })),
    google: Boolean(getSetting('googleKey', '')),
    cloud: cloudStatus(),
    rfb: (() => { const st = rfbStatus(); return { total: st.total, ufs: st.meta?.ufs || [], month: st.meta?.month || null, running: st.running }; })(),
    company: companyName(),
    whatsapp: { status: waStatus().status, aiReady: aiReady(), aiActive: aiSummary() },
    alerts: unseenCount(),
    publicUrl: publicBase(),
    sellers,
    model: modelSummary(),
  });
});

const mask = (k) => (k ? `${k.slice(0, 6)}…${k.slice(-4)}` : '');
app.get('/api/settings', (req, res) => {
  const key = getSetting('googleKey', '');
  const gk = getSetting('geminiKey', '');
  res.json({
    isAdmin: isAdmin(req),
    fonts: FONTS.map(({ id, label }) => ({ id, label })),
    brand: brandFor(req.accountId),
    loginUrl: `${publicBase() || ''}/?c=${brandFor(req.accountId).slug || ''}`,
    googleKeyMasked: mask(key), hasGoogleKey: Boolean(key), company: companyName(),
    aiKeyMasked: mask(gk), hasAiKey: Boolean(gk), aiKeyFromEnv: !gk && aiReady(),
    aiBrief: getSetting('aiBrief', '') || defaultBriefFor(), aiModel: aiModel(), phoneFilter: phoneFilter(),
    businessType: businessType(), cases: cases(),
    aiAnswerAll: answerAll(), aiIgnore: ignoredNumbers(),
    publicUrl: getSetting('publicUrl', '') || '',
    pagespeedKeyMasked: mask(getSetting('pagespeedKey', '')),
    notifyNumber: getSetting('notifyNumber', '') || '',
    agenda: agendaConfig(), agendaDefaults: DEFAULT_AGENDA,
    cadence: cadenceConfig(), cadenceDefaults: DEFAULT_CADENCE,
    sendLimits: sendLimits(), sendLimitsDefaults: DEFAULT_LIMITS,
  });
});

const clampNum = (v, min, max, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb; };
const hhmm = (v, fb) => (/^\d{2}:\d{2}$/.test(String(v || '')) ? String(v) : fb);
const days = (v, fb) => (Array.isArray(v) ? [...new Set(v.map(Number).filter((d) => d >= 0 && d <= 6))] : fb);

app.put('/api/settings', async (req, res) => {
  const b = req.body || {};
  const admin = isAdmin(req);
  // O vendedor só troca o número que recebe os avisos da IA.
  const ADMIN_KEYS = ['phoneFilter', 'businessType', 'cases', 'googleKey', 'company', 'geminiKey', 'aiBrief', 'aiAnswerAll', 'aiIgnore', 'publicUrl', 'pagespeedKey', 'agenda', 'cadence', 'sendLimits'];
  if (!admin && ADMIN_KEYS.some((k) => b[k] !== undefined)) return bad(res, 'Só o administrador muda essas configurações.', 403);
  let warning = null;
  if (typeof b.notifyNumber === 'string') {
    const d = b.notifyNumber.replace(/\D/g, '');
    if (d && (d.length < 10 || d.length > 13)) return bad(res, 'Número de aviso inválido. Use DDD + número.');
    setSetting('notifyNumber', d);
  }
  if (typeof b.aiAnswerAll === 'boolean') { setSetting('aiAnswerAll', b.aiAnswerAll); bus.emit('status', { accountId: req.accountId, ...waStatus() }); }
  if (Array.isArray(b.aiIgnore)) {
    const nums = [...new Set(b.aiIgnore.map((n) => String(n).replace(/\D/g, '')).filter((n) => n.length >= 10 && n.length <= 13))].slice(0, 500);
    setSetting('aiIgnore', nums);
  }
  if (typeof b.company === 'string' && b.company.trim()) setSetting('company', b.company.trim().slice(0, 60));
  if (BUSINESS_TYPES.includes(b.businessType)) {
    // O texto padrão da IA acompanha o modo, a não ser que o administrador tenha escrito um próprio.
    const cur = getSetting('aiBrief', '');
    if (!cur || cur === defaultBriefFor(businessType())) setSetting('aiBrief', '');
    setSetting('businessType', b.businessType);
  }
  if (Array.isArray(b.cases)) setSetting('cases', cleanCases(b.cases));
  if (['telefone', 'celular', 'todos'].includes(b.phoneFilter)) setSetting('phoneFilter', b.phoneFilter);
  if (typeof b.aiBrief === 'string') setSetting('aiBrief', b.aiBrief.trim() === defaultBriefFor(b.businessType || businessType()) ? '' : b.aiBrief.trim().slice(0, 6000));
  if (typeof b.publicUrl === 'string') {
    const u = b.publicUrl.trim().replace(/\/+$/, '');
    if (u && !/^https?:\/\/[^\s/]+/.test(u)) return bad(res, 'Endereço público inválido. Ex.: https://synch.suaempresa.com.br');
    setGlobal('publicUrl', u);
  }
  if (typeof b.pagespeedKey === 'string') setGlobal('pagespeedKey', b.pagespeedKey.trim());
  if (b.agenda && typeof b.agenda === 'object') {
    const a = b.agenda;
    setSetting('agenda', {
      weekdays: days(a.weekdays, DEFAULT_AGENDA.weekdays), start: hhmm(a.start, DEFAULT_AGENDA.start), end: hhmm(a.end, DEFAULT_AGENDA.end),
      lunchStart: a.lunchStart ? hhmm(a.lunchStart, '') : '', lunchEnd: a.lunchEnd ? hhmm(a.lunchEnd, '') : '',
      durationMin: clampNum(a.durationMin, 10, 120, 20), stepMin: clampNum(a.stepMin, 10, 120, 30),
      minNoticeHours: clampNum(a.minNoticeHours, 0, 72, 3), horizonDays: clampNum(a.horizonDays, 1, 30, 7),
      meetLink: String(a.meetLink || '').trim().slice(0, 300),
    });
  }
  if (b.cadence && typeof b.cadence === 'object') {
    setSetting('cadence', {
      enabled: Boolean(b.cadence.enabled),
      steps: (Array.isArray(b.cadence.steps) ? b.cadence.steps : []).slice(0, 5).map((s) => ({ days: clampNum(s.days, 1, 30, 2), text: String(s.text || '').slice(0, 1000) })).filter((s) => s.text.trim()),
    });
  }
  if (b.sendLimits && typeof b.sendLimits === 'object') {
    const l = b.sendLimits;
    setSetting('sendLimits', {
      firstPerHour: clampNum(l.firstPerHour, 1, 60, DEFAULT_LIMITS.firstPerHour), firstPerDay: clampNum(l.firstPerDay, 1, 300, DEFAULT_LIMITS.firstPerDay),
      followupPerDay: clampNum(l.followupPerDay, 0, 300, DEFAULT_LIMITS.followupPerDay), minGapSec: clampNum(l.minGapSec, 10, 600, DEFAULT_LIMITS.minGapSec),
      start: hhmm(l.start, DEFAULT_LIMITS.start), end: hhmm(l.end, DEFAULT_LIMITS.end), weekdays: days(l.weekdays, DEFAULT_LIMITS.weekdays),
      warmupDays: clampNum(l.warmupDays, 0, 60, DEFAULT_LIMITS.warmupDays), warmupStart: clampNum(l.warmupStart, 1, 100, DEFAULT_LIMITS.warmupStart),
    });
  }
  if (typeof b.geminiKey === 'string') {
    let k = b.geminiKey.trim();
    if (k) {
      try { const r = await testGeminiKey(k); k = r.key; setSetting('geminiModels', r.models); warning = r.warning || null; } catch (e) { return bad(res, e.message); }
    }
    setSetting('geminiKey', k);
    if (k) probeModels().catch(() => {});
  }
  if (typeof b.googleKey === 'string') {
    const k = b.googleKey.trim();
    if (k) {
      try { await testGoogleKey(k); } catch (e) { return bad(res, e.message); }
    }
    setSetting('googleKey', k);
  }
  res.json({ ok: true, warning });
});

app.get('/api/sellers', (req, res) => res.json(db.prepare('SELECT id, name, capacity FROM sellers ORDER BY name').all()));
app.post('/api/sellers', (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 60);
  const capacity = Math.max(1, Math.min(200, Number(req.body?.capacity) || 25));
  if (!name) return bad(res, 'Informe o nome do vendedor.');
  if (!isAdmin(req) && name !== req.user.name) return bad(res, 'Você só pode ajustar a sua própria capacidade.', 403);
  try {
    const row = db.prepare('INSERT INTO sellers(name, capacity) VALUES(?, ?) ON CONFLICT(name) DO UPDATE SET capacity=excluded.capacity RETURNING id, name, capacity').get(name, capacity);
    res.json(row);
  } catch (e) { bad(res, e.message); }
});
app.delete('/api/sellers/:id', adminOnly, (req, res) => { db.prepare('DELETE FROM sellers WHERE id = ?').run(Number(req.params.id)); res.json({ ok: true }); });

// ---------- base CNPJ (Receita Federal) ----------
let latestCache = null;
app.get('/api/rfb', async (req, res) => {
  const st = rfbStatus();
  if (!latestCache || Date.now() - latestCache.at > 6 * 3600_000) {
    try { latestCache = { at: Date.now(), month: (await latestMonth()).month }; } catch { latestCache = { at: Date.now() - 5.9 * 3600_000, month: null }; }
  }
  res.json({ ...st, latestMonth: latestCache.month, ufsAll: UFS });
});
app.post('/api/rfb/import', adminOnly, (req, res) => {
  const ufs = Array.isArray(req.body?.ufs) ? req.body.ufs : [];
  try { startRfbImport({ ufs }); res.json({ ok: true }); } catch (e) { bad(res, e.message); }
});
app.post('/api/rfb/cancel', adminOnly, (req, res) => { cancelRfbImport(); res.json({ ok: true }); });

// ---------- buscas ----------
app.post('/api/searches', (req, res) => {
  const { city, neighborhood, niches, radiusKm, scope = 'cidade', uf } = req.body || {};
  if (scope === 'cidade' && (!city || String(city).trim().length < 2)) return bad(res, 'Informe a cidade (ex.: Campinas, SP).');
  const list = (Array.isArray(niches) ? niches : []).filter((n) => NICHE_BY_ID[n]);
  if (!list.length) return bad(res, 'Escolha pelo menos um segmento.');
  if (list.length > 8) return bad(res, 'Escolha no máximo 8 segmentos por busca.');
  const r = Math.max(0.5, Math.min(25, Number(radiusKm) || 5));
  try {
    const id = startSearch({ city: String(city || '').trim(), neighborhood: neighborhood ? String(neighborhood).trim() : null, niches: list, radiusKm: r, createdBy: who(req), scope, uf });
    res.json({ id });
  } catch (e) { bad(res, e.message); }
});

// ---------- buscas automáticas ----------
app.get('/api/auto-searches', (req, res) => { collectAutoResults(); res.json(listAutoSearches()); });
app.post('/api/auto-searches', (req, res) => {
  try {
    const id = createAutoSearch({ ...(req.body || {}), owner: who(req) });
    if (req.body?.runNow) runAutoSearch(id);
    res.json(listAutoSearches());
  } catch (e) { bad(res, e.message); }
});
app.patch('/api/auto-searches/:id', (req, res) => { updateAutoSearch(req.params.id, req.body || {}); res.json(listAutoSearches()); });
app.delete('/api/auto-searches/:id', (req, res) => { deleteAutoSearch(req.params.id); res.json(listAutoSearches()); });
app.post('/api/auto-searches/:id/run', (req, res) => { try { res.json({ searchId: runAutoSearch(req.params.id) }); } catch (e) { bad(res, e.message); } });

app.get('/api/searches', (req, res) => {
  const rows = db.prepare('SELECT * FROM searches ORDER BY id DESC LIMIT 30').all();
  res.json(rows.map((s) => ({ ...s, niches: JSON.parse(s.niches), sources: JSON.parse(s.sources) })));
});

app.get('/api/searches/:id', (req, res) => {
  const s = db.prepare('SELECT * FROM searches WHERE id = ?').get(Number(req.params.id));
  if (!s) return bad(res, 'Busca não encontrada.', 404);
  const job = getJob(s.id);
  res.json({ ...s, niches: JSON.parse(s.niches), sources: JSON.parse(s.sources), live: job?.state || null });
});

app.post('/api/searches/:id/cancel', (req, res) => res.json({ ok: cancelSearch(req.params.id) }));

app.get('/api/searches/:id/events', (req, res) => {
  const id = Number(req.params.id);
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  const job = getJob(id);
  if (!job) {
    const s = db.prepare('SELECT * FROM searches WHERE id = ?').get(id);
    send(s?.status === 'error' ? 'error' : 'done', { stage: s?.stage || 'done', done: true, message: s?.error || '' });
    return res.end();
  }
  send('progress', job.state);
  if (job.state.done) { send(job.state.stage === 'error' ? 'error' : 'done', job.state); return res.end(); }
  const onEvent = (e) => { send(e.type, e.data); if (e.type === 'done' || e.type === 'error') res.end(); };
  job.emitter.on('event', onEvent);
  const ping = setInterval(() => res.write(': ping\n\n'), 15000);
  req.on('close', () => { clearInterval(ping); job.emitter.off('event', onEvent); });
});

// ---------- leads ----------
function leadFilters(q) {
  const where = ['b.score IS NOT NULL'];
  const params = [];
  let from = 'businesses b';
  if (q.searchId) { from += ' JOIN search_results sr ON sr.business_id = b.id AND sr.search_id = ?'; params.push(Number(q.searchId)); }
  if (q.temperature) { const t = String(q.temperature).split(',').filter((x) => ['quente', 'morno', 'frio'].includes(x)); if (t.length) { where.push(`b.temperature IN (${t.map(() => '?').join(',')})`); params.push(...t); } }
  if (q.status) { const s = String(q.status).split(',').filter((x) => STATUS_IDS.includes(x)); if (s.length) { where.push(`b.status IN (${s.map(() => '?').join(',')})`); params.push(...s); } }
  if (q.niche) { const n = String(q.niche).split(',').filter((x) => NICHE_BY_ID[x]); if (n.length) { where.push(`b.niche IN (${n.map(() => '?').join(',')})`); params.push(...n); } }
  if (q.pain) { const p = String(q.pain).split(','); where.push(`json_extract(b.pain, '$.code') IN (${p.map(() => '?').join(',')})`); params.push(...p); }
  if (q.owner) { if (q.owner === '__none') where.push('b.owner IS NULL'); else { where.push('b.owner = ?'); params.push(String(q.owner)); } }
  if (q.hideChains !== '0') where.push('b.chain = 0');
  if (q.contactable === '1') where.push(`b.phone IS NOT NULL AND b.phone != '' AND b.dnc = 0`);
  // Empresas sem número não aparecem (quando a conta pede só quem tem telefone).
  const phoneSql = q.allPhones === '1' ? null : phoneFilterSql('b');
  if (phoneSql) where.push(phoneSql);
  if (q.q) { where.push('(b.name LIKE ? OR b.neighborhood LIKE ? OR b.address LIKE ?)'); const like = `%${String(q.q).slice(0, 80)}%`; params.push(like, like, like); }
  return { from, where: where.join(' AND '), params };
}

const SORTS = { score: 'b.score DESC, b.reviews DESC', reviews: 'b.reviews DESC NULLS LAST, b.score DESC', rating: 'b.rating DESC NULLS LAST, b.score DESC', name: 'b.name COLLATE NOCASE ASC', recent: 'b.updated_at DESC' };

app.get('/api/leads', (req, res) => {
  const { from, where, params } = leadFilters(req.query);
  const order = SORTS[req.query.sort] || SORTS.score;
  const limit = Math.min(1000, Number(req.query.limit) || 300);
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const rows = db.prepare(`SELECT b.* FROM ${from} WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...params, limit, offset);
  const totals = db.prepare(`SELECT COUNT(*) total, SUM(json_extract(b.pain,'$.code') NOT IN ('site_ok')) needSite FROM ${from} WHERE ${where}`).get(...params);
  const facet = leadFilters({ ...req.query, temperature: '' });
  const temps = db.prepare(`SELECT b.temperature t, COUNT(*) n FROM ${facet.from} WHERE ${facet.where} GROUP BY b.temperature`).all(...facet.params);
  for (const t of ['quente', 'morno', 'frio']) totals[t] = temps.find((x) => x.t === t)?.n || 0;
  totals.needSite = totals.needSite || 0;
  res.json({ leads: rows.map(rowToLead), totals });
});

app.get('/api/leads/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(Number(req.params.id));
  if (!row) return bad(res, 'Lead não encontrado.', 404);
  const lead = rowToLead(row);
  const events = db.prepare('SELECT who, type, detail, at FROM events WHERE business_id = ? ORDER BY at DESC, id DESC LIMIT 50').all(row.id);
  const company = companyName();
  // Variante já usada fica; senão, o teste A/B escolhe.
  const raiox = row.raiox ? { ...JSON.parse(row.raiox), ...linkFor('raiox', row.id) } : null;
  const variant = (row.variant && row.variant !== 'C' ? row.variant : null) || chooseVariant({ canRaiox: Boolean(raiox?.url) });
  const approach = buildApproach({ ...row, audit: lead.audit }, { seller: who(req) || '', company, variant, raioxUrl: raiox?.url || null, mode: businessType() });
  const snaps = row.status === 'ganho' ? snapshotsFor(row.id) : [];
  const meetings = meetingsFor(row.id).map((m) => ({ ...m, label: humanSlot(m.starts_at), calendarUrl: googleCalendarUrl(m, row, company) }));
  res.json({
    ...lead, events, approach, ai: aiInfo(row), meetings, tasks: tasksFor(row.id),
    slots: offerSlots().map((s) => ({ key: s, label: humanSlot(s) })),
    proposal: row.proposal ? JSON.parse(row.proposal) : null,
    marketing: {
      mode: businessType(),
      presence: presence(row),
      gbp: row.gbp ? JSON.parse(row.gbp) : null,
      mapsRank: row.maps_rank ? JSON.parse(row.maps_rank) : null,
      raiox,
      report: row.status === 'ganho' ? { ...linkFor('report', row.id), count: snaps.length, last: snaps[snaps.length - 1] || null } : null,
      hasGoogleKey: Boolean(getSetting('googleKey', '')),
    },
  });
});

// ---------- marketing (agência) ----------
app.post('/api/leads/:id/marketing', async (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT id FROM businesses WHERE id = ?').get(id);
  if (!row) return bad(res, 'Lead não encontrado.', 404);
  const out = await enrichLead(id);
  if (!out.hasKey) return bad(res, 'Para ver o Perfil do Google e a posição no Maps, cadastre a chave do Google em Configurações.');
  rescoreBusiness(id);
  const fresh = db.prepare('SELECT * FROM businesses WHERE id = ?').get(id);
  res.json({ presence: presence(fresh), gbp: fresh.gbp ? JSON.parse(fresh.gbp) : null, mapsRank: fresh.maps_rank ? JSON.parse(fresh.maps_rank) : null, warning: out.errors[0] || null });
});
app.post('/api/leads/:id/raiox', async (req, res) => {
  const id = Number(req.params.id);
  try {
    const out = await buildRaiox(id);
    rescoreBusiness(id);
    db.prepare('INSERT INTO events(business_id, who, type, detail) VALUES(?,?,?,?)').run(id, who(req), 'raiox', `Raio-X gerado (nota ${out.raiox.score})`);
    res.json({ ...out, warning: !out.hasKey ? 'Sem a chave do Google, o Raio-X mostra só o site. Com a chave, entram Perfil do Google, avaliações e posição no Maps.' : out.errors[0] || null });
  } catch (e) { bad(res, e.message); }
});
app.post('/api/leads/:id/report', async (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT status FROM businesses WHERE id = ?').get(id);
  if (!row) return bad(res, 'Lead não encontrado.', 404);
  if (row.status !== 'ganho') return bad(res, 'O relatório mensal é para clientes ganhos.');
  try { res.json({ ...(await takeSnapshot(id)), count: snapshotsFor(id).length }); } catch (e) { bad(res, e.message); }
});

// ---------- WhatsApp + IA ----------
const waPayload = () => ({ ...waStatus(), aiReady: aiReady(), aiActive: aiSummary(), answerAll: answerAll(), sending: sendStats(), cadence: { enabled: cadenceConfig().enabled, due: dueFollowups().length } });
app.get('/api/wa', (req, res) => res.json(waPayload()));
app.post('/api/wa/connect', async (req, res) => {
  try { res.json(await connectWhatsApp()); } catch (e) { bad(res, `Não consegui iniciar o WhatsApp: ${e.message}`, 500); }
});
app.post('/api/wa/disconnect', async (req, res) => res.json(await disconnectWhatsApp({ logout: Boolean(req.body?.logout) })));

app.get('/api/wa/events', (req, res) => {
  const acc = req.accountId;
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  const mine = (e) => e?.accountId === acc;
  const onStatus = (s) => { if (mine(s)) withAccount(acc, () => send('status', waPayload())); };
  const onMessage = (m) => { if (mine(m)) send('message', m); };
  const onLead = (l) => { if (mine(l)) send('lead', l); };
  bus.on('status', onStatus); bus.on('message', onMessage); bus.on('lead', onLead);
  send('status', waPayload());
  const ping = setInterval(() => res.write('event: ping\ndata: {}\n\n'), 20000);
  req.on('close', () => { clearInterval(ping); bus.off('status', onStatus); bus.off('message', onMessage); bus.off('lead', onLead); });
});

app.get('/api/leads/:id/messages', (req, res) => {
  const row = db.prepare('SELECT id, ai_enabled, ai_state, ai_summary, wa_jid FROM businesses WHERE id = ?').get(Number(req.params.id));
  if (!row) return bad(res, 'Lead não encontrado.', 404);
  res.json({ messages: listMessages(row.id), ai: aiInfo(row) });
});
app.post('/api/leads/:id/messages', async (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (!text) return bad(res, 'Escreva a mensagem.');
  if (text.length > 3000) return bad(res, 'Mensagem longa demais.');
  const variant = VARIANTS[req.body?.variant] ? req.body.variant : null;
  try { res.json(await sendFromApp(Number(req.params.id), text, who(req), { variant })); } catch (e) { bad(res, e.message); }
});
app.post('/api/leads/:id/ai', (req, res) => {
  const id = Number(req.params.id);
  const enabled = Boolean(req.body?.enabled);
  if (enabled && !aiReady()) return bad(res, 'Cadastre a chave do Google Gemini em Configurações → WhatsApp e IA.');
  try { setAi(id, enabled, who(req)); } catch (e) { return bad(res, e.message); }
  const row = db.prepare('SELECT id, ai_enabled, ai_state, ai_summary, wa_jid FROM businesses WHERE id = ?').get(id);
  res.json({ ai: aiInfo(row) });
});

function retrainAndRescore() {
  const r = trainFromOutcomes(db.prepare(TRAIN_SQL).all());
  if (r.trained) rescoreAll();
  return r;
}

app.patch('/api/leads/:id', (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(id);
  if (!row) return bad(res, 'Lead não encontrado.', 404);
  const { status, owner, notes, nextActionAt, dealValue, event, lossReason, cadenceOff, variant } = req.body || {};
  const me = who(req);
  const sets = [];
  const params = [];
  const log = [];
  if (status !== undefined) {
    if (!STATUS_IDS.includes(status)) return bad(res, 'Status inválido.');
    if (status !== row.status) {
      sets.push('status = ?'); params.push(status);
      log.push(['status', `${row.status} → ${status}`]);
      if (status === 'contatado' && !row.contacted_at) sets.push(`contacted_at = datetime('now')`);
      if (status === 'ganho' || status === 'perdido') sets.push(`closed_at = datetime('now')`);
      if (status !== 'perdido' && row.loss_reason) sets.push('loss_reason = NULL');
      if (!row.owner && !owner && me) { sets.push('owner = ?'); params.push(me); }
    }
  }
  if (lossReason !== undefined) {
    if (lossReason && !LOSS_REASON_IDS.includes(lossReason)) return bad(res, 'Motivo de perda inválido.');
    sets.push('loss_reason = ?'); params.push(lossReason || null);
    if (lossReason) log.push(['perda', LOSS_REASONS.find((l) => l.id === lossReason)?.label]);
  }
  if (owner !== undefined) { sets.push('owner = ?'); params.push(owner || null); log.push(['owner', owner ? `atribuído a ${owner}` : 'sem responsável']); }
  if (notes !== undefined) { sets.push('notes = ?'); params.push(String(notes).slice(0, 5000)); }
  if (nextActionAt !== undefined) { sets.push('next_action_at = ?'); params.push(nextActionAt || null); if (nextActionAt) log.push(['followup', `retorno em ${nextActionAt}`]); }
  if (dealValue !== undefined) { sets.push('deal_value = ?'); params.push(dealValue === null || dealValue === '' ? null : Number(dealValue)); }
  if (cadenceOff !== undefined) { sets.push('cadence_off = ?'); params.push(cadenceOff ? 1 : 0); log.push(['followup', cadenceOff ? 'follow-up automático desligado' : 'follow-up automático ligado']); }
  // Abordagem pelo link do WhatsApp (celular do vendedor): conta como primeira mensagem para o teste A/B e as travas.
  if (event === 'whatsapp' && !row.first_contact_at) {
    sets.push(`first_contact_at = datetime('now')`);
    if (VARIANTS[variant]) { sets.push('variant = ?'); params.push(variant); }
    recordSend('first', id);
  }
  if (event && typeof event === 'string') log.push([event.slice(0, 40), null]);
  if (sets.length) db.prepare(`UPDATE businesses SET ${sets.join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(...params, id);
  const ins = db.prepare('INSERT INTO events(business_id, who, type, detail) VALUES(?,?,?,?)');
  for (const [type, detail] of log) ins.run(id, me, type, detail);

  if (status === 'ganho' && row.status !== 'ganho') {
    createPostSaleTasks(id);
    // Foto inicial: o ponto de partida do relatório mensal.
    if (!snapshotsFor(id).length) takeSnapshot(id).catch((e) => console.warn('[relatório]', e.message));
  }
  let retrained = null;
  const LEARN = ['ganho', 'perdido', 'reuniao', 'proposta'];
  if (status !== undefined && status !== row.status && (LEARN.includes(status) || LEARN.includes(row.status))) retrained = retrainAndRescore();
  res.json({ lead: rowToLead(db.prepare('SELECT * FROM businesses WHERE id = ?').get(id)), retrained });
});

app.post('/api/leads/:id/reaudit', async (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT website FROM businesses WHERE id = ?').get(id);
  if (!row) return bad(res, 'Lead não encontrado.', 404);
  const audit = await withPageSpeed(await auditWebsite(row.website, { force: true }), getSetting('pagespeedKey', '') || getSetting('googleKey', ''));
  db.prepare(`UPDATE businesses SET audit=?, audited_at=datetime('now') WHERE id=?`).run(JSON.stringify(audit), id);
  rescoreBusiness(id);
  res.json(rowToLead(db.prepare('SELECT * FROM businesses WHERE id = ?').get(id)));
});

app.patch('/api/leads/:id/website', async (req, res) => {
  const id = Number(req.params.id);
  const website = String(req.body?.website || '').trim() || null;
  db.prepare(`UPDATE businesses SET website=?, audit=NULL, audited_at=NULL WHERE id=?`).run(website, id);
  const audit = await auditWebsite(website, { force: true });
  db.prepare(`UPDATE businesses SET audit=?, audited_at=datetime('now') WHERE id=?`).run(JSON.stringify(audit), id);
  rescoreBusiness(id);
  res.json(rowToLead(db.prepare('SELECT * FROM businesses WHERE id = ?').get(id)));
});

app.post('/api/leads/:id/dnc', (req, res) => {
  const row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(Number(req.params.id));
  if (!row) return bad(res, 'Lead não encontrado.', 404);
  try {
    addDnc({ phone: classifyPhone(row.phone).digits || (row.wa_jid || '').split('@')[0], cnpj: row.cnpj, name: row.name, reason: req.body?.reason || 'Pediu para não ser contatado', accountId: req.accountId, who: who(req) });
    if (!row.phone && !row.cnpj && !row.wa_jid) db.prepare(`UPDATE businesses SET dnc = 1, status = 'descartado', ai_enabled = 0 WHERE id = ?`).run(row.id);
  } catch (e) {
    // Sem telefone nem CNPJ: marca só este lead.
    db.prepare(`UPDATE businesses SET dnc = 1, status = 'descartado', ai_enabled = 0 WHERE id = ?`).run(row.id);
  }
  res.json({ lead: rowToLead(db.prepare('SELECT * FROM businesses WHERE id = ?').get(row.id)) });
});

// ---------- modelos de site para a empresa do lead ----------
const parseJson = (s, d = null) => { try { return JSON.parse(s || 'null') ?? d; } catch { return d; } };
const siteMessage = (row, url, req) => {
  const seller = who(req) || '';
  const company = companyName();
  return `Oi, ${row.name}! Tudo bem? ${seller ? `Aqui é ${seller.split(' ')[0]}, da ${company}. ` : `Aqui é da ${company}. `}Montei uma prévia de como poderia ficar o novo site de vocês, já com o nome e o WhatsApp da ${row.name}:\n${url}\n\nDá uma olhada e me diz o que achou?`;
};
app.get('/api/leads/:id/sites', (req, res) => {
  const row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(Number(req.params.id));
  if (!row) return bad(res, 'Lead não encontrado.', 404);
  const t = templatesFor(row.niche);
  const site = parseJson(row.site);
  const link = site ? linkFor('site', row.id) : null;
  res.json({ ...t, nicheLabel: NICHE_BY_ID[row.niche]?.label || row.category || '', palette: siteData(row).pal, current: site ? { ...site, url: link.url, path: link.path } : null });
});
app.get('/api/leads/:id/site-preview/:tpl', async (req, res) => {
  const row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(Number(req.params.id));
  if (!row || !isTemplate(req.params.tpl)) return res.status(404).send('Modelo não encontrado.');
  const photos = await photosFor(row).catch(() => []);
  const data = siteData(row, { accent: req.query.accent, photos, photoBase: `/api/leads/${row.id}/site` });
  res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, max-age=60' });
  const html = renderSite(req.params.tpl, data, { preview: false });
  res.send(req.query.thumb ? asThumb(html) : html);
});
app.get('/api/leads/:id/site/foto/:i', async (req, res) => {
  const row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).end();
  const p = (await photosFor(row).catch(() => ({ own: [] }))).own[Number(req.params.i)];
  const uri = p?.google ? await googlePhotoUri(p.google).catch(() => null) : p?.url;
  return uri ? res.redirect(302, uri) : res.status(404).end();
});
app.post('/api/leads/:id/site', (req, res) => {
  const row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(Number(req.params.id));
  if (!row) return bad(res, 'Lead não encontrado.', 404);
  const tpl = String(req.body?.template || '');
  if (!isTemplate(tpl)) return bad(res, 'Escolha um modelo.');
  const accent = /^#[0-9a-f]{6}$/i.test(req.body?.accent || '') ? req.body.accent.toLowerCase() : null;
  const site = { template: tpl, accent, at: new Date().toISOString(), by: who(req) || null };
  db.prepare(`UPDATE businesses SET site = ?, updated_at = datetime('now') WHERE id = ?`).run(JSON.stringify(site), row.id);
  const link = linkFor('site', row.id);
  if (!link.url) return bad(res, 'Não consegui descobrir o endereço público do sistema. Abra o sistema pelo link do servidor e tente de novo.');
  const name = TEMPLATES.find((t) => t.id === tpl)?.name || tpl;
  db.prepare('INSERT INTO events(business_id, who, type, detail) VALUES(?,?,?,?)').run(row.id, who(req), 'site', `site criado no modelo ${name}`);
  const message = siteMessage(row, link.url, req);
  const ph = classifyPhone(row.phone);
  res.json({ ok: true, site, url: link.url, path: link.path, message, waUrl: ph.kind === 'mobile' ? `https://wa.me/${ph.digits}?text=${encodeURIComponent(message)}` : null });
});

// Biblioteca: ver os modelos de qualquer segmento com uma empresa de exemplo.
app.get('/api/site-samples/:niche/:tpl', async (req, res) => {
  const n = NICHE_BY_ID[req.params.niche];
  if (!n || !isTemplate(req.params.tpl)) return res.status(404).send('Modelo não encontrado.');
  const name = String(req.query.name || '').trim().slice(0, 60) || 'Sua Empresa';
  const row = { id: 0, name, niche: n.id, phone: '(71) 99999-0000', neighborhood: 'Centro', city: String(req.query.city || '').slice(0, 60) || 'Sua cidade', address: 'Rua Exemplo, 100 - Centro' };
  const photos = await photosFor({ ...row, id: `amostra-${n.id}` }).catch(() => []);
  res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, max-age=300' });
  const html = renderSite(req.params.tpl, siteData(row, { accent: req.query.accent, photos }), { preview: false });
  res.send(req.query.thumb ? asThumb(html) : html);
});
app.get('/api/site-samples', (req, res) => {
  res.json({ templates: TEMPLATES, niches: NICHES.map((n) => ({ id: n.id, label: n.label, group: n.group, recommended: templatesFor(n.id).recommended })) });
});

// ---------- sugestões de cidade ----------
app.get('/api/cities', async (req, res) => {
  try { res.json({ cities: await suggestCities(String(req.query.q || '').slice(0, 60), { uf: req.query.uf || null }) }); }
  catch (e) { bad(res, e.message); }
});

// ---------- IA escreve a mensagem de abordagem ----------
app.post('/api/leads/:id/ai-message', async (req, res) => {
  if (!aiReady()) return bad(res, 'Para a IA escrever, cadastre a chave do Google Gemini em Configurações → WhatsApp e IA.');
  const row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(Number(req.params.id));
  if (!row) return bad(res, 'Lead não encontrado.', 404);
  const history = db.prepare('SELECT direction, author, text FROM messages WHERE business_id = ? ORDER BY id').all(row.id);
  const kind = req.body?.kind === 'followup' || (row.first_contact_at && !history.some((m) => m.direction === 'in')) ? 'followup' : 'whatsapp';
  try {
    let audit = null; try { audit = JSON.parse(row.audit || 'null'); } catch { /* sem auditoria */ }
    const out = await draftFirstMessage({ ...row, audit }, history, { company: companyName(), seller: who(req) || '', kind, tone: req.body?.tone || '' });
    db.prepare('INSERT INTO events(business_id, who, type, detail) VALUES(?,?,?,?)').run(row.id, who(req), 'ia', 'mensagem escrita pela IA');
    res.json({ ...out, kind });
  } catch (e) { bad(res, friendlyError ? friendlyError(e) : e.message); }
});

// ---------- proposta ----------

app.post('/api/leads/:id/proposal', async (req, res) => {
  const row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(Number(req.params.id));
  if (!row) return bad(res, 'Lead não encontrado.', 404);
  let draft;
  let warning = null;
  if (req.body?.draft && typeof req.body.draft === 'object') draft = req.body.draft; // edição manual
  else if (aiReady()) {
    try { draft = await draftProposal({ ...row, audit: JSON.parse(row.audit || 'null') }, db.prepare('SELECT direction, author, text FROM messages WHERE business_id = ? ORDER BY id').all(row.id), { company: companyName() }); }
    catch (e) { draft = fallbackDraft(row); warning = `A IA não conseguiu escrever agora; usei um modelo básico. (${String(e.message).slice(0, 100)})`; }
  } else { draft = fallbackDraft(row); warning = 'Sem a chave do Gemini, a proposta sai de um modelo básico. Edite antes de enviar.'; }
  db.prepare('UPDATE businesses SET proposal = ? WHERE id = ?').run(JSON.stringify(draft), row.id);
  db.prepare('INSERT INTO events(business_id, who, type, detail) VALUES(?,?,?,?)').run(row.id, who(req), 'proposta', req.body?.draft ? 'proposta editada' : 'proposta gerada');
  res.json({ draft, warning });
});

app.get('/api/leads/:id/proposal.html', (req, res) => {
  const row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).send('Lead não encontrado.');
  const draft = row.proposal ? JSON.parse(row.proposal) : fallbackDraft(row);
  res.set('Content-Type', 'text/html; charset=utf-8').send(renderProposal(row, draft, { company: companyName(), seller: row.owner || who(req) || '', logoUrl: brandFor(req.accountId).logoUrl, accent: contrast(brandFor(req.accountId).accent, '#ffffff') >= 3 ? brandFor(req.accountId).accent : null }));
});

// ---------- agenda ----------
app.get('/api/agenda', (req, res) => {
  const company = companyName();
  const meetings = upcomingMeetings().map((m) => ({ ...m, label: humanSlot(m.starts_at), calendarUrl: googleCalendarUrl(m, m, company) }));
  let token = gdb.prepare(`SELECT token FROM public_links WHERE account_id = ? AND kind = 'ics'`).get(req.accountId)?.token;
  if (!token) { token = randomBytes(15).toString('base64url'); gdb.prepare(`INSERT INTO public_links(token, account_id, kind) VALUES(?,?,'ics')`).run(token, req.accountId); }
  const base = publicBase();
  res.json({ meetings, slots: offerSlots().map((s) => ({ key: s, label: humanSlot(s) })), icsPath: `/cal/${token}.ics`, icsUrl: base ? `${base}/cal/${token}.ics` : null, config: agendaConfig() });
});
app.post('/api/leads/:id/meetings', (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM businesses WHERE id = ?').get(id)) return bad(res, 'Lead não encontrado.', 404);
  const startsAt = String(req.body?.startsAt || '');
  if (req.body?.checkFree !== false && !isSlotFree(startsAt) && db.prepare(`SELECT 1 FROM meetings WHERE status='marcada' AND starts_at = ?`).get(startsAt)) return bad(res, 'Esse horário já está ocupado.');
  try { const m = bookMeeting(id, startsAt, { who: who(req) }); res.json({ ...m, label: humanSlot(m.starts_at) }); } catch (e) { bad(res, e.message); }
});
app.patch('/api/meetings/:id', (req, res) => { try { setMeetingStatus(req.params.id, req.body?.status); res.json({ ok: true }); } catch (e) { bad(res, e.message); } });

// ---------- tarefas (pós-venda) ----------
app.post('/api/tasks/:id', (req, res) => { completeTask(req.params.id, req.body?.done !== false); res.json({ ok: true }); });

// ---------- fila de hoje ----------
app.get('/api/queue', (req, res) => {
  const owner = req.query.owner ? String(req.query.owner) : who(req);
  const seller = owner ? db.prepare('SELECT capacity FROM sellers WHERE name = ?').get(owner) : null;
  const capacity = seller?.capacity || 25;
  const contactedToday = owner ? db.prepare(`SELECT COUNT(DISTINCT business_id) n FROM events WHERE who = ? AND type IN ('whatsapp','ligacao','email','status') AND date(at, 'localtime') = date('now', 'localtime')`).get(owner).n : 0;
  const followUps = db.prepare(`SELECT * FROM businesses WHERE next_action_at IS NOT NULL AND date(next_action_at) <= date('now','localtime')
      AND status NOT IN ('ganho','perdido','descartado') AND dnc = 0 ${owner ? 'AND (owner = ? OR owner IS NULL)' : ''} ORDER BY next_action_at ASC, score DESC LIMIT 50`).all(...(owner ? [owner] : []));
  const remaining = Math.max(0, capacity - contactedToday - followUps.length);
  // Fila principal: só quem dá para chamar no WhatsApp. Número fixo vai para a lista "Só ligação".
  const fresh = db.prepare(`SELECT * FROM businesses WHERE status = 'novo' AND chain = 0 AND dnc = 0 AND temperature IN ('quente','morno')
      AND ${phoneKindSql('mobile', 'businesses')} AND (owner IS NULL ${owner ? 'OR owner = ?' : ''})
      ORDER BY (owner IS NOT NULL) DESC, score DESC LIMIT ?`).all(...(owner ? [owner] : []), remaining + 200);
  const callOnly = phoneFilter() === 'celular' ? [] : db.prepare(`SELECT * FROM businesses WHERE status = 'novo' AND chain = 0 AND dnc = 0 AND temperature IN ('quente','morno')
      AND ${phoneKindSql('landline', 'businesses')} AND (owner IS NULL ${owner ? 'OR owner = ?' : ''})
      ORDER BY (owner IS NOT NULL) DESC, score DESC LIMIT 100`).all(...(owner ? [owner] : []));
  const company = companyName();
  const today = new Date(); today.setHours(23, 59, 0, 0);
  res.json({
    owner, capacity, contactedToday,
    followUps: followUps.map(rowToLead),
    fresh: fresh.slice(0, remaining).map(rowToLead),
    overflow: Math.max(0, fresh.length - remaining),
    callOnly: callOnly.map(rowToLead),
    tasks: dueTasks({ owner }),
    meetingsToday: upcomingMeetings({ days: 1 }).filter((m) => m.starts_at.slice(0, 10) === new Date().toLocaleDateString('sv-SE')).map((m) => ({ ...m, label: humanSlot(m.starts_at), calendarUrl: googleCalendarUrl(m, m, company) })),
    sending: sendStats(),
  });
});

// ---------- pipeline ----------
app.get('/api/pipeline', (req, res) => {
  const owner = req.query.owner && req.query.owner !== '__all' ? String(req.query.owner) : null;
  const rows = db.prepare(`SELECT * FROM businesses WHERE status NOT IN ('novo','descartado') ${owner ? 'AND owner = ?' : ''} ORDER BY updated_at DESC LIMIT 600`).all(...(owner ? [owner] : []));
  const columns = STATUSES.filter((s) => !['novo', 'descartado'].includes(s.id)).map((s) => ({ ...s, leads: rows.filter((r) => r.status === s.id).map(rowToLead) }));
  const won = rows.filter((r) => r.status === 'ganho');
  res.json({ columns, wonValue: won.reduce((s, r) => s + (r.deal_value || 0), 0) });
});

// ---------- modelo ----------
app.get('/api/model', (req, res) => {
  const w = currentWeights();
  const buckets = db.prepare(`SELECT temperature, COUNT(*) total, SUM(status='ganho') ganhos, SUM(status='perdido') perdidos,
      SUM(status NOT IN ('novo','descartado')) trabalhados FROM businesses WHERE score IS NOT NULL GROUP BY temperature`).all();
  res.json({
    summary: modelSummary(),
    groups: Object.entries(FEATURE_GROUPS).map(([group, keys]) => ({ group, features: keys.map((k) => ({ key: k, label: FEATURE_INFO[k], prior: PRIOR[k], weight: w[k] })) })),
    bias: { prior: PRIOR.bias, weight: w.bias },
    buckets,
  });
});
app.post('/api/model/retrain', (req, res) => res.json(retrainAndRescore()));
app.post('/api/model/reset', adminOnly, (req, res) => {
  db.prepare(`DELETE FROM settings WHERE key = 'model'`).run();
  rescoreAll();
  res.json({ ok: true });
});

// ---------- resultados, alertas, parecidos ----------
app.get('/api/stats', (req, res) => res.json(dashboard({ days: req.query.days, owner: req.query.owner || null })));
app.get('/api/insights/lookalike', (req, res) => res.json(lookalike()));
app.get('/api/alerts', (req, res) => res.json({ alerts: listAlerts({ unseenOnly: req.query.unseen === '1' }), unseen: unseenCount() }));
app.post('/api/alerts/seen', (req, res) => { markSeen(req.body?.id ?? null); res.json({ ok: true, unseen: unseenCount() }); });
app.post('/api/alerts/scan', async (req, res) => {
  const out = await runDailyScans();
  setSetting('lastScanAt', new Date().toISOString());
  res.json({ ok: true, found: out, unseen: unseenCount() });
});
app.get('/api/cadence/preview', (req, res) => {
  const cfg = cadenceConfig();
  const sample = db.prepare(`SELECT * FROM businesses WHERE status = 'contatado' ORDER BY score DESC LIMIT 1`).get() || { name: 'Clínica Exemplo', niche: 'dentista' };
  res.json({ due: dueFollowups(cfg).length, steps: cfg.steps.map((s) => ({ ...s, example: fillTemplate(s.text, sample, { company: companyName(), seller: who(req) || '' }) })) });
});
app.get('/api/variants', (req, res) => res.json(variantStats()));

// ---------- exportação ----------
app.get('/api/export.csv', (req, res) => {
  const { from, where, params } = leadFilters(req.query);
  const rows = db.prepare(`SELECT b.* FROM ${from} WHERE ${where} ORDER BY b.score DESC LIMIT 5000`).all(...params);
  const cols = ['Nota', 'Temperatura', 'Dor', 'Nome', 'Segmento', 'Bairro', 'Endereço', 'Telefone', 'Tipo de telefone', 'Site', 'Nota Google', 'Avaliações', 'Status', 'Motivo da perda', 'Responsável', 'Não contatar', 'Google Maps'];
  const esc = (v) => { const s = v == null ? '' : String(v); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [cols.join(';')];
  for (const r of rows) {
    const l = rowToLead(r);
    lines.push([l.score, l.temperature, l.pain?.label, l.name, l.nicheLabel, l.neighborhood, l.address, l.phone, l.phoneKind, l.website, l.rating, l.reviews, l.status,
      LOSS_REASONS.find((x) => x.id === l.lossReason)?.label, l.owner, l.dnc ? 'sim' : '', l.mapsUrl].map(esc).join(';'));
  }
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="synch-leads-${new Date().toISOString().slice(0, 10)}.csv"` });
  res.send('﻿' + lines.join('\n'));
});

// ---------- páginas públicas (sem login) ----------
// Raio-X digital: o lead abre pelo link; o vendedor é avisado na hora.
// Site público da empresa (prévia para mandar ao cliente).
const siteRow = (token) => {
  const link = gdb.prepare(`SELECT account_id, ref_id FROM public_links WHERE token = ? AND kind = 'site'`).get(String(token));
  return link || null;
};
app.get('/s/:token', (req, res) => {
  const link = siteRow(req.params.token);
  if (!link) return res.status(404).send('Página não encontrada.');
  withAccount(link.account_id, async () => {
    const row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(link.ref_id);
    const site = row && !row.dnc ? parseJson(row.site) : null;
    if (!site) { res.status(404).send('Página não disponível.'); return; }
    const photos = await photosFor(row).catch(() => []);
    const data = siteData(row, { accent: site.accent, photos, photoBase: `/s/${req.params.token}` });
    const me = waStatus().me;
    res.set({ 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' });
    res.send(renderSite(site.template, data, { preview: true, agency: companyName(link.account_id), agencyPhone: me ? me.split('@')[0].split(':')[0] : null }));
    if (req.query.preview === '1') return;
    if (!db.prepare(`SELECT 1 FROM events WHERE business_id = ? AND type = 'site_aberto' AND at >= datetime('now', '-6 hours')`).get(row.id)) {
      db.prepare('INSERT INTO events(business_id, who, type, detail) VALUES(?,?,?,?)').run(row.id, 'Cliente', 'site_aberto', 'abriu a prévia do site');
      addAlert({ kind: 'site_aberto', key: `site:${row.id}:${new Date().toISOString().slice(0, 13)}`, businessId: row.id, title: `${row.name} abriu a prévia do site`, detail: 'Bom momento para chamar: o interesse está quente.' });
    }
  });
});
app.get('/s/:token/foto/:i', (req, res) => {
  const link = siteRow(req.params.token);
  if (!link) return res.status(404).end();
  withAccount(link.account_id, async () => {
    const row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(link.ref_id);
    const p = row ? (await photosFor(row).catch(() => ({ own: [] }))).own[Number(req.params.i)] : null;
    const uri = p?.google ? await googlePhotoUri(p.google).catch(() => null) : p?.url;
    if (uri) res.redirect(302, uri); else res.status(404).end();
  });
});

app.get('/r/:token', (req, res) => {
  const link = gdb.prepare(`SELECT account_id, ref_id FROM public_links WHERE token = ? AND kind = 'raiox'`).get(String(req.params.token));
  if (!link) return res.status(404).send('Raio-X não encontrado.');
  withAccount(link.account_id, () => {
    const row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(link.ref_id);
    if (!row || row.dnc) { res.status(404).send('Raio-X não disponível.'); return; }
    const me = waStatus().me;
    res.set({ 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' });
    res.send(renderRaiox(row, { brand: brandFor(link.account_id), salesPhone: me ? me.split('@')[0].split(':')[0] : null, seller: row.owner || '' }));
    if (req.query.preview === '1') return; // o próprio vendedor conferindo
    if (!db.prepare(`SELECT 1 FROM events WHERE business_id = ? AND type = 'raiox_aberto' AND at >= datetime('now', '-6 hours')`).get(row.id)) {
      db.prepare('INSERT INTO events(business_id, who, type, detail) VALUES(?,?,?,?)').run(row.id, 'Cliente', 'raiox_aberto', 'abriu o Raio-X digital');
      const isNew = addAlert({ kind: 'raiox_aberto', key: `raiox:${row.id}:${new Date().toISOString().slice(0, 13)}`, businessId: row.id, title: `${row.name} abriu o Raio-X`, detail: 'Bom momento para ligar: o assunto está fresco.' });
      if (isNew) notifyOwner(`👀 ${row.name} acabou de abrir o Raio-X digital. Bom momento para ligar${row.phone ? `: ${row.phone}` : ''}.`).catch(() => {});
    }
  });
});
// Relatório mensal de um cliente ganho.
app.get('/relatorio/:token', (req, res) => {
  const link = gdb.prepare(`SELECT account_id, ref_id FROM public_links WHERE token = ? AND kind = 'report'`).get(String(req.params.token));
  if (!link) return res.status(404).send('Relatório não encontrado.');
  withAccount(link.account_id, () => {
    const row = db.prepare('SELECT * FROM businesses WHERE id = ?').get(link.ref_id);
    const snaps = row ? snapshotsFor(row.id) : [];
    if (!row || !snaps.length) { res.status(404).send('Relatório ainda não gerado.'); return; }
    res.set({ 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' });
    res.send(renderReport(row, snaps, { brand: brandFor(link.account_id) }));
  });
});
// Agenda .ics: o vendedor assina no Google Agenda / celular.
app.get('/cal/:token.ics', (req, res) => {
  const link = gdb.prepare(`SELECT account_id FROM public_links WHERE token = ? AND kind = 'ics'`).get(String(req.params.token));
  if (!link) return res.status(404).send('Agenda não encontrada.');
  withAccount(link.account_id, () => {
    res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' });
    res.send(icsFeed(companyName()));
  });
});

// ---------- front-end compilado ----------
const dist = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'web', 'dist');
if (existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(resolve(dist, 'index.html')));
}

app.use((err, req, res, _next) => { console.error(err); res.status(500).json({ error: 'Erro interno. Tente de novo.' }); });

// ---------- rotinas em segundo plano (para cada conta) ----------
function forEachAccount(fn) {
  for (const a of listAccounts({ activeOnly: true })) {
    withAccount(a.id, () => Promise.resolve().then(fn).catch((e) => console.error(`[conta ${a.id}]`, e.message)));
  }
}

function startBackground() {
  // Silêncio prolongado vira "perdido": na subida e a cada hora.
  setTimeout(() => forEachAccount(() => sweepSilent()), 15_000).unref();
  setInterval(() => forEachAccount(() => sweepSilent()), 60 * 60_000).unref();
  // Buscas automáticas: confere a cada 15 minutos se alguma venceu (uma por vez por conta).
  setInterval(() => forEachAccount(() => runDueAutoSearches()), 15 * 60_000).unref();
  // Follow-ups automáticos: a cada 10 minutos (só dentro da janela de envio).
  setInterval(() => forEachAccount(() => runCadence()), 10 * 60_000).unref();
  // Alertas: uma vez por dia, de manhã; e logo depois de uma importação nova da base CNPJ.
  setInterval(() => forEachAccount(async () => {
    const last = getSetting('lastScanAt', null);
    const h = new Date().getHours();
    const importedAt = getGlobal('rfbMeta', null)?.importedAt;
    const lastNew = getSetting('lastNewCoScanAt', null);
    if (importedAt && (!lastNew || importedAt > lastNew)) { setSetting('lastNewCoScanAt', new Date().toISOString()); await scanNewCompanies(); }
    if (h >= 7 && h <= 20 && (!last || Date.now() - Date.parse(last) > 20 * 3600_000)) {
      setSetting('lastScanAt', new Date().toISOString());
      await runDailyScans();
    }
    // Relatório mensal dos clientes ganhos (cada cliente, no máximo uma foto a cada 25 dias).
    const lastRep = getSetting('lastReportScanAt', null);
    if (h >= 7 && h <= 20 && (!lastRep || Date.now() - Date.parse(lastRep) > 20 * 3600_000)) {
      setSetting('lastReportScanAt', new Date().toISOString());
      await runMonthlyReports();
    }
  }), 30 * 60_000).unref();
}

const PORT = Number(process.env.SYNCH_PORT) || Number(process.env.PORT) || 3000; // o Render define PORT
startBackups();
startCloudSync();
if (!isMemory) setTimeout(warmCities, 5000).unref?.(); // baixa a lista de cidades do IBGE em segundo plano
// Liga os códigos por e-mail assim que a senha de app for cadastrada no Supabase.
refreshMail();
setInterval(refreshMail, 5 * 60_000).unref();
app.listen(PORT, '0.0.0.0', () => {
  const lan = Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
  console.log(`${platformName()} em http://localhost:${PORT}${lan ? `  (rede local: http://${lan}:${PORT})` : ''}`);
  probeModels().catch(() => {});
  startBackground();
  // Cada conta reconecta o próprio WhatsApp, se já foi pareado.
  // SYNCH_NO_WA=1 sobe o servidor sem reconectar (útil para mexer só na interface).
  if (!process.env.SYNCH_NO_WA) {
    for (const a of listAccounts({ activeOnly: true })) {
      if (hasSession(a.id)) connectWhatsApp(a.id).then(() => console.log(`WhatsApp da conta "${a.name}": reconectando…`)).catch((e) => console.error(`WhatsApp da conta "${a.name}":`, e.message));
    }
  }
});

export { app };
