// Dados salvos na nuvem (Supabase Storage), para servidores sem disco (ex.: Render grátis).
// O sistema continua usando SQLite local; a cada poucos minutos, e ao desligar, envia uma cópia
// compactada dos bancos (contas, logins, senhas, marcas, leads, conversas) e das sessões do
// WhatsApp. Ao ligar numa máquina vazia, baixa essa cópia antes de abrir os bancos (start.js).
// A base CNPJ fica de fora: é grande e dá para importar de novo.
//
// Variáveis de ambiente: SUPABASE_URL, SUPABASE_SERVICE_KEY e (opcional) SUPABASE_BUCKET.
import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const URL_ = () => String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = () => process.env.SUPABASE_SERVICE_KEY || '';
const BUCKET = () => process.env.SUPABASE_BUCKET || 'synch-dados';
const PREFIX = () => process.env.SUPABASE_PREFIX || 'principal';
export const cloudEnabled = () => Boolean(URL_() && KEY());

const status = { enabled: false, lastSaveAt: null, lastError: null, restoredAt: null, bytes: 0 };
export const cloudStatus = () => ({ ...status, enabled: cloudEnabled() });

async function api(method, path, body, headers = {}) {
  const res = await fetch(`${URL_()}/storage/v1/${path}`, {
    method,
    // Chave nova do Supabase (sb_secret_…) vai só no apikey; a antiga (service_role, JWT) vai nos dois.
    headers: { ...(KEY().startsWith('eyJ') ? { Authorization: `Bearer ${KEY()}` } : {}), apikey: KEY(), ...headers },
    body,
    signal: AbortSignal.timeout(60_000),
  });
  return res;
}

async function ensureBucket() {
  const r = await api('POST', 'bucket', JSON.stringify({ id: BUCKET(), name: BUCKET(), public: false }), { 'Content-Type': 'application/json' });
  if (!r.ok && r.status !== 400 && r.status !== 409) throw new Error(`Supabase recusou criar o bucket (${r.status}): ${(await r.text()).slice(0, 160)}`);
}

async function put(name, buf) {
  const r = await api('POST', `object/${BUCKET()}/${PREFIX()}/${name}`, buf, { 'Content-Type': 'application/octet-stream', 'x-upsert': 'true' });
  if (!r.ok) throw new Error(`Supabase recusou salvar ${name} (${r.status}): ${(await r.text()).slice(0, 160)}`);
}

async function get(name) {
  const r = await api('GET', `object/${BUCKET()}/${PREFIX()}/${name}`);
  if (r.status === 404 || r.status === 400) return null;
  if (!r.ok) throw new Error(`Supabase recusou ler ${name} (${r.status})`);
  return Buffer.from(await r.arrayBuffer());
}

/** Junta os arquivos de uma pasta num único pacote (caminho → conteúdo). */
export function packDir(dir) {
  const out = {};
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else out[relative(dir, p)] = readFileSync(p).toString('base64');
    }
  };
  if (existsSync(dir)) walk(dir);
  return Buffer.from(JSON.stringify(out));
}
export function unpackDir(buf, dir) {
  const files = JSON.parse(buf.toString());
  for (const [rel, b64] of Object.entries(files)) {
    if (rel.includes('..')) continue;
    const p = resolve(dir, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, Buffer.from(b64, 'base64'));
  }
  return Object.keys(files).length;
}

// ---------------------------------------------------------------- restaurar (antes de abrir os bancos)
/** Chamado por start.js numa máquina sem dados: baixa a última cópia da nuvem. */
export async function restoreFromCloud(dataDir) {
  if (!cloudEnabled()) return { restored: false, reason: 'desligado' };
  if (existsSync(resolve(dataDir, 'synch.db'))) return { restored: false, reason: 'já há dados locais' };
  const manifest = await get('manifest.json');
  if (!manifest) return { restored: false, reason: 'nenhuma cópia na nuvem ainda' };
  const m = JSON.parse(manifest.toString());
  mkdirSync(resolve(dataDir, 'accounts'), { recursive: true });
  for (const f of m.files) {
    const buf = await get(f.name);
    if (!buf) continue;
    const data = gunzipSync(buf);
    if (f.kind === 'dir') unpackDir(data, resolve(dataDir, f.path));
    else { mkdirSync(dirname(resolve(dataDir, f.path)), { recursive: true }); writeFileSync(resolve(dataDir, f.path), data); }
  }
  status.restoredAt = new Date().toISOString();
  return { restored: true, files: m.files.length, savedAt: m.savedAt };
}

// ---------------------------------------------------------------- salvar
const lastHash = new Map();
const sha = (b) => createHash('sha1').update(b).digest('hex');

/** Gera e envia a cópia; só manda o que mudou desde o último envio. */
export async function saveToCloud() {
  if (!cloudEnabled()) return null;
  const { gdb, DATA_DIR, ACCOUNTS_DIR, isMemory } = await import('./db.js');
  if (isMemory) return null;
  const { DatabaseSync } = await import('node:sqlite');
  const tmp = resolve(DATA_DIR, '.cloud-tmp');
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const files = [];
  const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
  try {
    // Banco global sem a base CNPJ: contas, logins, sessões, marcas, configurações, links, não contatar.
    const gpath = resolve(tmp, 'synch.db');
    new DatabaseSync(gpath).close();
    gdb.exec(`ATTACH DATABASE ${q(gpath)} AS cl`);
    try {
      for (const t of ['settings', 'accounts', 'users', 'sessions', 'public_links', 'dnc']) {
        const sql = gdb.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name=?`).get(t)?.sql;
        if (!sql) continue;
        gdb.exec(sql.replace(/CREATE TABLE (IF NOT EXISTS )?/i, 'CREATE TABLE cl.'));
        gdb.exec(`INSERT INTO cl.${t} SELECT * FROM main.${t}`);
      }
    } finally { gdb.exec('DETACH DATABASE cl'); }
    files.push({ name: 'synch.db.gz', path: 'synch.db', kind: 'file', buf: readFileSync(gpath) });
    // Bancos das contas e sessões do WhatsApp
    for (const f of readdirSync(ACCOUNTS_DIR)) {
      const full = resolve(ACCOUNTS_DIR, f);
      if (/^\d+\.db$/.test(f)) {
        const dest = resolve(tmp, f);
        const src = new DatabaseSync(full);
        try { src.exec(`VACUUM INTO ${q(dest)}`); } finally { src.close(); }
        files.push({ name: `conta-${f}.gz`, path: `accounts/${f}`, kind: 'file', buf: readFileSync(dest) });
      } else if (/^\d+$/.test(f) && statSync(full).isDirectory()) {
        files.push({ name: `conta-${f}-arquivos.json.gz`, path: `accounts/${f}`, kind: 'dir', buf: packDir(full) });
      }
    }
    await ensureBucket();
    let sent = 0;
    for (const f of files) {
      const h = sha(f.buf);
      if (lastHash.get(f.name) === h) continue;
      const gz = gzipSync(f.buf);
      await put(f.name, gz);
      lastHash.set(f.name, h);
      sent += gz.length;
    }
    if (sent || !lastHash.has('manifest')) {
      await put('manifest.json', Buffer.from(JSON.stringify({ savedAt: new Date().toISOString(), files: files.map(({ name, path, kind }) => ({ name, path, kind })) })));
      lastHash.set('manifest', '1');
    }
    status.lastSaveAt = new Date().toISOString();
    status.lastError = null;
    status.bytes = sent;
    return { files: files.length, sent };
  } catch (e) {
    status.lastError = e.message;
    throw e;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Salva a cada 2 minutos e ao desligar (o Render avisa com SIGTERM antes de parar). */
export function startCloudSync() {
  if (!cloudEnabled()) return;
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await saveToCloud(); } catch (e) { console.warn('[nuvem] não consegui salvar:', e.message); } finally { busy = false; }
  };
  setTimeout(tick, 20_000).unref();
  setInterval(tick, 2 * 60_000).unref();
  const bye = async (sig) => {
    console.log(`[nuvem] ${sig}: salvando antes de desligar…`);
    try { await saveToCloud(); console.log('[nuvem] salvo.'); } catch (e) { console.warn('[nuvem] falhou ao desligar:', e.message); }
    process.exit(0);
  };
  process.once('SIGTERM', () => bye('SIGTERM'));
  process.once('SIGINT', () => bye('SIGINT'));
}
