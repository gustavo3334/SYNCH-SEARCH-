// Bancos de dados (SQLite nativo do Node).
//
// - Banco GLOBAL (data/synch.db): base CNPJ da Receita (vários GB, compartilhada por todas as contas),
//   cache de auditorias, contas, usuários, sessões, lista de "não contatar" e configurações globais
//   (chaves do Google e do Gemini).
// - Um banco POR CONTA (data/accounts/<id>.db): leads, buscas, conversas, reuniões, alertas,
//   tarefas e as configurações da conta. Uma conta nunca enxerga os dados de outra.
//
// O módulo exporta `db`, que sempre aponta para o banco da conta do contexto atual (ver tenant.js),
// e `gdb`, o banco global.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { currentAccount } from './tenant.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MEMORY = process.env.SYNCH_DB === ':memory:';
// Pasta dos dados: SYNCH_DATA (ex.: o disco persistente do Render, /var/data) ou ./data.
const GLOBAL_PATH = process.env.SYNCH_DB || resolve(process.env.SYNCH_DATA || resolve(root, 'data'), 'synch.db');
export const DATA_DIR = MEMORY ? null : dirname(GLOBAL_PATH);
export const ACCOUNTS_DIR = MEMORY ? null : resolve(DATA_DIR, 'accounts');
if (!MEMORY) mkdirSync(ACCOUNTS_DIR, { recursive: true });
export const GLOBAL_DB_PATH = MEMORY ? null : GLOBAL_PATH;

const PRAGMAS = 'PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 15000;';

export const gdb = new DatabaseSync(GLOBAL_PATH);
gdb.exec(PRAGMAS);

/** Conexão separada ao banco global para trabalhos longos (importação da base CNPJ). */
export function openConnection() {
  const c = new DatabaseSync(GLOBAL_PATH);
  c.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 15000; PRAGMA synchronous = NORMAL;');
  return c;
}

// ---------------------------------------------------------------- banco global
gdb.exec(`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'vendedor')),
  account_id INTEGER REFERENCES accounts(id),
  active INTEGER NOT NULL DEFAULT 1,
  must_change INTEGER NOT NULL DEFAULT 0,
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
-- Links públicos (Raio-X, relatório mensal, agenda .ics): o token diz de qual conta é.
CREATE TABLE IF NOT EXISTS public_links (
  token TEXT PRIMARY KEY,
  account_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  ref_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_links_ref ON public_links(account_id, kind, ref_id);
-- Lista de "não contatar" (LGPD). Vale para TODAS as contas: quem pediu para não receber
-- mensagens da Synch não recebe de nenhum número.
CREATE TABLE IF NOT EXISTS dnc (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone_key TEXT,
  cnpj TEXT,
  name TEXT,
  reason TEXT,
  account_id INTEGER,
  added_by TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_dnc_phone ON dnc(phone_key) WHERE phone_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_dnc_cnpj ON dnc(cnpj) WHERE cnpj IS NOT NULL;

-- Base CNPJ (Receita Federal), agrupada por (UF, município, segmento): "dentistas de São Paulo"
-- é uma leitura sequencial, não milhares de saltos.
CREATE TABLE IF NOT EXISTS rfb_estab (
  cnpj TEXT NOT NULL, basico TEXT NOT NULL, matriz INTEGER, fantasia TEXT, cnae TEXT, niche TEXT NOT NULL,
  inicio TEXT, logradouro TEXT, numero TEXT, complemento TEXT, bairro TEXT, bairro_norm TEXT, cep TEXT,
  uf TEXT NOT NULL, mun_cod TEXT NOT NULL, tel1 TEXT, tel2 TEXT, email TEXT, email_domain TEXT,
  PRIMARY KEY (uf, mun_cod, niche, cnpj)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_rfb_basico ON rfb_estab(basico);
CREATE TABLE IF NOT EXISTS rfb_empresa (basico TEXT PRIMARY KEY, razao TEXT, natureza TEXT, capital REAL, porte TEXT);
CREATE TABLE IF NOT EXISTS rfb_simples (basico TEXT PRIMARY KEY, mei INTEGER);
CREATE TABLE IF NOT EXISTS rfb_municipio (cod TEXT PRIMARY KEY, nome TEXT, norm TEXT);
CREATE INDEX IF NOT EXISTS idx_rfb_mun_norm ON rfb_municipio(norm);
CREATE TABLE IF NOT EXISTS rfb_domain_freq (domain TEXT PRIMARY KEY, n INTEGER);
CREATE TABLE IF NOT EXISTS rfb_phone_freq (phone TEXT PRIMARY KEY, n INTEGER);
`);

// White label: endereço (slug), identidade visual e logo de cada conta.
{
  const have = new Set(gdb.prepare('PRAGMA table_info(accounts)').all().map((c) => c.name));
  for (const [name, type] of Object.entries({ slug: 'TEXT', brand: 'TEXT', logo: 'BLOB', logo_mime: 'TEXT' })) if (!have.has(name)) gdb.exec(`ALTER TABLE accounts ADD COLUMN ${name} ${type}`);
  gdb.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_slug ON accounts(slug) WHERE slug IS NOT NULL');
}
// E-mail de cada login (recebe o código para trocar a senha) e os códigos enviados.
{
  const have = new Set(gdb.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
  if (!have.has('email')) gdb.exec('ALTER TABLE users ADD COLUMN email TEXT');
  gdb.exec(`CREATE TABLE IF NOT EXISTS auth_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    purpose TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
}

// ---------------------------------------------------------------- bancos das contas
const TENANT_SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS sellers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  capacity INTEGER NOT NULL DEFAULT 25,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS businesses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  google_id TEXT UNIQUE,
  osm_id TEXT UNIQUE,
  name TEXT NOT NULL,
  niche TEXT, category TEXT, address TEXT, neighborhood TEXT, city TEXT, lat REAL, lon REAL,
  phone TEXT, phone_kind TEXT, website TEXT, instagram TEXT, rating REAL, reviews INTEGER, photos INTEGER,
  has_hours INTEGER, price_level INTEGER, business_status TEXT, maps_url TEXT,
  chain INTEGER NOT NULL DEFAULT 0,
  sources TEXT NOT NULL DEFAULT '[]',
  audit TEXT, audited_at TEXT, features TEXT, score INTEGER, probability REAL, temperature TEXT,
  pain TEXT, explanation TEXT, competitor_share REAL,
  status TEXT NOT NULL DEFAULT 'novo',
  owner TEXT,
  notes TEXT NOT NULL DEFAULT '',
  next_action_at TEXT, contacted_at TEXT, closed_at TEXT, deal_value REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_biz_score ON businesses(score DESC);
CREATE INDEX IF NOT EXISTS idx_biz_status ON businesses(status);
CREATE INDEX IF NOT EXISTS idx_biz_owner ON businesses(owner);

CREATE TABLE IF NOT EXISTS searches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  city TEXT NOT NULL, neighborhood TEXT, niches TEXT NOT NULL, radius_km REAL NOT NULL, lat REAL, lon REAL,
  sources TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'running', stage TEXT, error TEXT,
  found INTEGER NOT NULL DEFAULT 0, created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), finished_at TEXT
);
CREATE TABLE IF NOT EXISTS search_results (
  search_id INTEGER NOT NULL REFERENCES searches(id) ON DELETE CASCADE,
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  PRIMARY KEY (search_id, business_id)
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  who TEXT, type TEXT NOT NULL, detail TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_events_biz ON events(business_id, at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  direction TEXT NOT NULL,          -- 'in' (cliente) | 'out' (nós)
  author TEXT NOT NULL,             -- 'cliente' | 'ia' | 'cadencia' | nome do vendedor
  text TEXT NOT NULL,
  wa_id TEXT UNIQUE,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_msg_biz ON messages(business_id, id);

-- Reuniões marcadas (pela IA ou pelo vendedor). starts_at em horário local: 'AAAA-MM-DDTHH:MM'.
CREATE TABLE IF NOT EXISTS meetings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  starts_at TEXT NOT NULL,
  duration_min INTEGER NOT NULL DEFAULT 20,
  status TEXT NOT NULL DEFAULT 'marcada',   -- marcada | realizada | cancelada | faltou
  created_by TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_meet_start ON meetings(starts_at);

-- Alertas de "momento de compra": empresa nova, site que caiu, domínio expirando...
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  dedupe_key TEXT NOT NULL UNIQUE,
  business_id INTEGER REFERENCES businesses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  detail TEXT,
  data TEXT,
  seen INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Tarefas com data (pós-venda: pedir indicação, oferecer automação, pesquisa de satisfação).
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  due_date TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  done_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_date) WHERE done_at IS NULL;

-- Buscas que se repetem sozinhas (todo dia, a cada 3 dias ou toda semana).
CREATE TABLE IF NOT EXISTS auto_searches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  city TEXT NOT NULL, neighborhood TEXT, niches TEXT NOT NULL, radius_km REAL NOT NULL,
  every_days INTEGER NOT NULL DEFAULT 1, owner TEXT, active INTEGER NOT NULL DEFAULT 1,
  last_run_at TEXT, last_search_id INTEGER, counted INTEGER NOT NULL DEFAULT 1,
  last_new INTEGER NOT NULL DEFAULT 0, total_new INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Fotos mensais da presença digital dos clientes ganhos (relatório mensal da agência).
CREATE TABLE IF NOT EXISTS snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_snap_biz ON snapshots(business_id, at);

-- Registro de envios automáticos/iniciados pelo app, para as travas de volume do WhatsApp.
CREATE TABLE IF NOT EXISTS send_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,       -- 'first' (primeira mensagem a um lead) | 'followup' | 'reply'
  business_id INTEGER,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_send_at ON send_log(at);
`;

const TENANT_COLUMNS = {
  cnpj: 'TEXT', email: 'TEXT', opened_at: 'TEXT', porte: 'TEXT', capital: 'REAL', mei: 'INTEGER',
  natureza: 'TEXT', phone_shared: 'INTEGER', website_derived: 'INTEGER',
  ai_enabled: 'INTEGER NOT NULL DEFAULT 0', ai_state: 'TEXT', wa_jid: 'TEXT', ai_manual_off: 'INTEGER NOT NULL DEFAULT 0', inbound: 'INTEGER NOT NULL DEFAULT 0',
  // novidades
  loss_reason: 'TEXT',            // motivo de perda estruturado
  ai_summary: 'TEXT',             // resumo da conversa feito pela IA (JSON)
  variant: 'TEXT',                // variante da mensagem de abertura (teste A/B)
  first_contact_at: 'TEXT',       // quando a primeira mensagem saiu (para medir a taxa de resposta)
  replied_at: 'TEXT',             // primeira resposta do cliente
  cadence_step: 'INTEGER NOT NULL DEFAULT 0',
  cadence_off: 'INTEGER NOT NULL DEFAULT 0',
  preview_photos: 'TEXT',
  dnc: 'INTEGER NOT NULL DEFAULT 0',
  proposal: 'TEXT',               // rascunho de proposta comercial (JSON)
  gbp: 'TEXT',                    // resumo do Perfil do Google (JSON)
  maps_rank: 'TEXT',              // posição no Google Maps contra os concorrentes (JSON)
  raiox: 'TEXT',                  // último Raio-X digital gerado (JSON)
  site: 'TEXT',                   // modelo de site escolhido para a empresa (JSON)
};

function ensureColumns(conn, table, cols) {
  const have = new Set(conn.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
  for (const [name, type] of Object.entries(cols)) if (!have.has(name)) conn.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
}

function setupTenant(conn) {
  conn.exec(PRAGMAS);
  conn.exec(TENANT_SCHEMA);
  ensureColumns(conn, 'businesses', TENANT_COLUMNS);
  ensureColumns(conn, 'searches', { scope: "TEXT NOT NULL DEFAULT 'cidade'", uf: 'TEXT' });
  ensureColumns(conn, 'auto_searches', { scope: "TEXT NOT NULL DEFAULT 'cidade'", uf: 'TEXT' });
  conn.exec(`
    CREATE INDEX IF NOT EXISTS idx_biz_wajid ON businesses(wa_jid) WHERE wa_jid IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_biz_cnpj ON businesses(cnpj) WHERE cnpj IS NOT NULL;
  `);
}

const tenants = new Map(); // accountId -> DatabaseSync
export function tenantPath(accountId) {
  return MEMORY ? ':memory:' : resolve(ACCOUNTS_DIR, `${Number(accountId)}.db`);
}
export function openTenant(accountId) {
  const id = Number(accountId);
  let conn = tenants.get(id);
  if (!conn) {
    conn = new DatabaseSync(tenantPath(id));
    setupTenant(conn);
    tenants.set(id, conn);
  }
  return conn;
}

function tenantDb() {
  const id = currentAccount();
  if (id == null) throw new Error('Nenhuma conta ativa neste contexto.');
  return openTenant(id);
}

// Comandos preparados são guardados por banco: o mesmo texto SQL serve a todas as contas.
const stmtCache = new WeakMap();
class TenantStatement {
  constructor(sql) { this.sql = sql; }
  resolve() {
    const conn = tenantDb();
    let m = stmtCache.get(conn);
    if (!m) { m = new Map(); stmtCache.set(conn, m); }
    let st = m.get(this.sql);
    if (!st) {
      if (m.size > 800) m.clear(); // SQL dinâmico (IN (?, ?, ...)) não pode crescer sem limite
      st = conn.prepare(this.sql);
      m.set(this.sql, st);
    }
    return st;
  }
  run(...a) { return this.resolve().run(...a); }
  get(...a) { return this.resolve().get(...a); }
  all(...a) { return this.resolve().all(...a); }
  iterate(...a) { return this.resolve().iterate(...a); }
}

/** Banco da conta atual. `db.prepare(sql)` pode ser chamado no topo dos módulos: só resolve a conta na hora de rodar. */
export const db = {
  prepare: (sql) => new TenantStatement(sql),
  exec: (sql) => tenantDb().exec(sql),
};

export function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

// ---------------------------------------------------------------- configurações
// Chaves globais (valem para todas as contas e só o admin altera). O resto é de cada conta.
export const GLOBAL_KEYS = new Set(['platformName', 'googleKey', 'geminiKey', 'geminiModels', 'geminiModel', 'rfbMeta', 'publicUrl', 'pagespeedKey', 'setupDone']);

const parseVal = (row, fallback) => {
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch { return row.value; }
};

export function getGlobal(key, fallback = null) {
  return parseVal(gdb.prepare('SELECT value FROM settings WHERE key = ?').get(key), fallback);
}
export function setGlobal(key, value) {
  gdb.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
}

export function getSetting(key, fallback = null) {
  // Chave do Google Places também pode vir do servidor (Render > Environment: GOOGLE_PLACES_KEY).
  if (key === 'googleKey') return getGlobal(key, '') || process.env.GOOGLE_PLACES_KEY || fallback;
  if (GLOBAL_KEYS.has(key)) return getGlobal(key, fallback);
  if (currentAccount() == null) return fallback;
  return parseVal(db.prepare('SELECT value FROM settings WHERE key = ?').get(key), fallback);
}

export function setSetting(key, value) {
  if (GLOBAL_KEYS.has(key)) return setGlobal(key, value);
  db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
}

export function cacheGet(key, maxAgeMs) {
  const row = gdb.prepare('SELECT value, at FROM cache WHERE key = ?').get(key);
  if (!row || Date.now() - row.at > maxAgeMs) return null;
  return JSON.parse(row.value);
}

export function cacheSet(key, value) {
  gdb.prepare('INSERT INTO cache(key, value, at) VALUES(?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, at = excluded.at')
    .run(key, JSON.stringify(value), Date.now());
}

export function listAccounts({ activeOnly = false } = {}) {
  return gdb.prepare(`SELECT id, name, slug, active, created_at FROM accounts ${activeOnly ? 'WHERE active = 1' : ''} ORDER BY id`).all();
}

// ---------------------------------------------------------------- migração da versão de conta única
// Até a versão anterior, leads, buscas e conversas ficavam no banco global. Na primeira vez que
// esta versão sobe, eles vão para a conta 1 e as tabelas antigas viram legacy_* (nada é apagado).
const OLD_TABLES = ['sellers', 'businesses', 'searches', 'search_results', 'events', 'messages'];
export function migrateSingleTenant(accountId) {
  if (MEMORY) return false;
  const hasOld = gdb.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name='businesses'`).get();
  if (!hasOld) return false;
  const t = openTenant(accountId);
  const cols = (conn, schema, table) => conn.prepare(`PRAGMA ${schema}.table_info(${table})`).all().map((c) => c.name);
  t.exec(`ATTACH DATABASE '${GLOBAL_PATH.replace(/'/g, "''")}' AS old`);
  try {
    t.exec('PRAGMA foreign_keys = OFF; BEGIN');
    for (const table of OLD_TABLES) {
      if (!t.prepare(`SELECT 1 FROM old.sqlite_master WHERE type='table' AND name=?`).get(table)) continue;
      const theirs = new Set(cols(t, 'old', table));
      const common = cols(t, 'main', table).filter((c) => theirs.has(c));
      if (!common.length) continue;
      const list = common.join(', ');
      t.exec(`INSERT OR IGNORE INTO main.${table} (${list}) SELECT ${list} FROM old.${table}`);
    }
    // Configurações que eram da empresa (nome, texto da IA, modelo aprendido...) vão para a conta.
    const rows = t.prepare('SELECT key, value FROM old.settings').all();
    const ins = t.prepare('INSERT OR IGNORE INTO main.settings(key, value) VALUES(?, ?)');
    for (const r of rows) if (!GLOBAL_KEYS.has(r.key)) ins.run(r.key, r.value);
    t.exec('COMMIT; PRAGMA foreign_keys = ON');
  } catch (e) {
    try { t.exec('ROLLBACK'); } catch { /* nada aberto */ }
    t.exec('PRAGMA foreign_keys = ON');
    t.exec('DETACH DATABASE old');
    throw e;
  }
  t.exec('DETACH DATABASE old');
  gdb.exec('PRAGMA foreign_keys = OFF');
  for (const table of OLD_TABLES) {
    if (gdb.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name=?`).get(table)) gdb.exec(`ALTER TABLE ${table} RENAME TO legacy_${table}`);
  }
  gdb.exec('PRAGMA foreign_keys = ON');
  return true;
}

export const isMemory = MEMORY;
export const legacyWaAuthDir = MEMORY ? null : resolve(DATA_DIR, 'wa-auth');
export const accountDir = (id) => (MEMORY ? null : resolve(ACCOUNTS_DIR, String(Number(id))));
