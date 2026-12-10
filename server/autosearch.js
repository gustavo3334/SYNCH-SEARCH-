// Buscas automáticas: repetem uma busca salva todo dia ou toda semana e trazem as empresas novas
// para a fila. Cada repetição vira uma busca normal; ao terminar, um alerta conta quantas entraram.
import { db } from './db.js';
import { startSearch, scopeLabel, SCOPES } from './jobs.js';
import { addAlert } from './alerts.js';
import { NICHE_BY_ID } from './niches.js';

const DAY = 86_400_000;
const label = (a) => `${JSON.parse(a.niches).map((n) => NICHE_BY_ID[n]?.label || n).join(', ')} em ${scopeLabel(a)}`;

export function listAutoSearches() {
  return db.prepare('SELECT * FROM auto_searches ORDER BY id DESC').all().map((a) => ({
    id: a.id, scope: a.scope || 'cidade', uf: a.uf, city: a.city, neighborhood: a.neighborhood, niches: JSON.parse(a.niches), radiusKm: a.radius_km,
    everyDays: a.every_days, owner: a.owner, active: Boolean(a.active), label: label(a),
    lastRunAt: a.last_run_at, lastNew: a.last_new, totalNew: a.total_new,
    nextRunAt: a.active ? new Date((a.last_run_at ? Date.parse(`${a.last_run_at}Z`) : Date.now()) + (a.last_run_at ? a.every_days * DAY : 0)).toISOString() : null,
  }));
}

export function createAutoSearch({ city, neighborhood, niches, radiusKm, everyDays = 1, owner = null, scope = 'cidade', uf = null }) {
  const list = (Array.isArray(niches) ? niches : []).filter((n) => NICHE_BY_ID[n]);
  scope = SCOPES.includes(scope) ? scope : 'cidade';
  if (scope === 'cidade' && (!city || String(city).trim().length < 2)) throw new Error('Informe a cidade.');
  if (scope === 'estado' && !/^[A-Za-z]{2}$/.test(String(uf || ''))) throw new Error('Escolha o estado.');
  if (scope !== 'cidade') { city = scopeLabel({ scope, uf: String(uf || '').toUpperCase() }); neighborhood = null; }
  if (!list.length) throw new Error('Escolha pelo menos um segmento.');
  if (db.prepare('SELECT COUNT(*) n FROM auto_searches').get().n >= 20) throw new Error('Limite de 20 buscas automáticas por conta.');
  const days = [1, 3, 7].includes(Number(everyDays)) ? Number(everyDays) : 1;
  const r = Math.max(0.5, Math.min(25, Number(radiusKm) || 5));
  return db.prepare('INSERT INTO auto_searches(city, neighborhood, niches, radius_km, every_days, owner, scope, uf) VALUES(?,?,?,?,?,?,?,?) RETURNING id')
    .get(String(city).trim(), neighborhood ? String(neighborhood).trim() : null, JSON.stringify(list), r, days, owner, scope, scope === 'estado' ? String(uf).toUpperCase() : null).id;
}

export function updateAutoSearch(id, { active, everyDays }) {
  if (active !== undefined) db.prepare('UPDATE auto_searches SET active = ? WHERE id = ?').run(active ? 1 : 0, Number(id));
  if ([1, 3, 7].includes(Number(everyDays))) db.prepare('UPDATE auto_searches SET every_days = ? WHERE id = ?').run(Number(everyDays), Number(id));
}
export function deleteAutoSearch(id) { db.prepare('DELETE FROM auto_searches WHERE id = ?').run(Number(id)); }

/** Começa a repetição de uma busca automática agora. */
export function runAutoSearch(id) {
  const a = db.prepare('SELECT * FROM auto_searches WHERE id = ?').get(Number(id));
  if (!a) throw new Error('Busca automática não encontrada.');
  const searchId = startSearch({ city: a.city, neighborhood: a.neighborhood, niches: JSON.parse(a.niches), radiusKm: a.radius_km, createdBy: a.owner || 'Busca automática', scope: a.scope || 'cidade', uf: a.uf });
  db.prepare(`UPDATE auto_searches SET last_run_at = datetime('now'), last_search_id = ?, counted = 0 WHERE id = ?`).run(searchId, a.id);
  return searchId;
}

/** Conta as empresas novas das repetições que terminaram e avisa num alerta. */
export function collectAutoResults() {
  const pending = db.prepare(`SELECT a.*, s.status, s.created_at s_created FROM auto_searches a JOIN searches s ON s.id = a.last_search_id WHERE a.counted = 0 AND s.status != 'running'`).all();
  for (const a of pending) {
    const n = a.status === 'done'
      ? db.prepare('SELECT COUNT(*) n FROM search_results sr JOIN businesses b ON b.id = sr.business_id WHERE sr.search_id = ? AND b.created_at >= ?').get(a.last_search_id, a.s_created).n
      : 0;
    db.prepare('UPDATE auto_searches SET counted = 1, last_new = ?, total_new = total_new + ? WHERE id = ?').run(n, n, a.id);
    if (n > 0) {
      addAlert({ kind: 'empresas_novas', key: `auto:${a.id}:${a.last_search_id}`, title: `${n} ${n === 1 ? 'empresa nova' : 'empresas novas'}: ${label(a)}`, detail: 'Trazidas pela busca automática. As melhores já estão na Fila de hoje.', data: { searchId: a.last_search_id } });
    }
  }
  return pending.length;
}

/** Chamado de hora em hora: roda (uma por vez) as buscas automáticas vencidas, entre 7h e 20h. */
export function runDueAutoSearches(now = new Date()) {
  collectAutoResults();
  const h = now.getHours();
  if (h < 7 || h > 20) return null;
  if (db.prepare(`SELECT 1 FROM searches WHERE status = 'running' AND created_at >= datetime('now', '-2 hours')`).get()) return null;
  const due = db.prepare(`SELECT id FROM auto_searches WHERE active = 1 AND (last_run_at IS NULL OR datetime(last_run_at, '+' || every_days || ' days', '-1 hours') <= datetime('now')) ORDER BY last_run_at IS NOT NULL, last_run_at LIMIT 1`).get();
  return due ? runAutoSearch(due.id) : null;
}
