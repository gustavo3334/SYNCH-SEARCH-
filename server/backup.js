// Cópia de segurança diária dos bancos (contas, logins, marcas, leads, conversas).
// A base CNPJ (tabelas rfb_*) fica de fora: é grande e dá para importar de novo.
// As cópias ficam em <pasta de dados>/backups/AAAA-MM-DD, guardadas por 7 dias.
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gdb, DATA_DIR, ACCOUNTS_DIR, isMemory } from './db.js';

const KEEP_DAYS = 7;
const GLOBAL_TABLES = ['settings', 'accounts', 'users', 'public_links', 'dnc'];
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

export function backupNow() {
  if (isMemory) return null;
  const day = new Date().toISOString().slice(0, 10);
  const dir = resolve(DATA_DIR, 'backups', day);
  mkdirSync(dir, { recursive: true });
  // Banco global: só as tabelas pequenas (sem a base CNPJ).
  const gpath = resolve(dir, 'synch.db');
  rmSync(gpath, { force: true });
  const out = new DatabaseSync(gpath);
  out.close();
  gdb.exec(`ATTACH DATABASE ${q(gpath)} AS bk`);
  try {
    for (const t of GLOBAL_TABLES) {
      const sql = gdb.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name=?`).get(t)?.sql;
      if (!sql) continue;
      gdb.exec(sql.replace(/CREATE TABLE (IF NOT EXISTS )?/i, 'CREATE TABLE bk.'));
      gdb.exec(`INSERT INTO bk.${t} SELECT * FROM main.${t}`);
    }
  } finally { gdb.exec('DETACH DATABASE bk'); }
  // Bancos das contas: cópia inteira e consistente (VACUUM INTO).
  mkdirSync(resolve(dir, 'accounts'), { recursive: true });
  for (const f of readdirSync(ACCOUNTS_DIR).filter((x) => /^\d+\.db$/.test(x))) {
    const dest = resolve(dir, 'accounts', f);
    rmSync(dest, { force: true });
    const src = new DatabaseSync(resolve(ACCOUNTS_DIR, f));
    try { src.exec(`VACUUM INTO ${q(dest)}`); } finally { src.close(); }
  }
  // Apaga cópias antigas
  const root = resolve(DATA_DIR, 'backups');
  const cut = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  for (const d of readdirSync(root)) if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d < cut) rmSync(resolve(root, d), { recursive: true, force: true });
  return dir;
}

/** Uma cópia por dia: roda na partida e depois a cada hora confere se a do dia já existe. */
export function startBackups() {
  if (isMemory) return;
  const tick = () => {
    const day = new Date().toISOString().slice(0, 10);
    if (existsSync(resolve(DATA_DIR, 'backups', day, 'synch.db'))) return;
    try { console.log('[backup] cópia salva em', backupNow()); } catch (e) { console.warn('[backup] falhou:', e.message); }
  };
  setTimeout(tick, 60_000);
  setInterval(tick, 3600_000).unref();
}
