import React, { useEffect, useState } from 'react';
import { Repeat, Play, Trash2 } from 'lucide-react';
import { api } from '../api.js';
import { useStore } from '../store.jsx';
import { fmtInt, relTime } from '../format.js';

const EVERY = [[1, 'todo dia'], [3, 'a cada 3 dias'], [7, 'toda semana']];

/** Buscas que se repetem sozinhas e trazem empresas novas para a fila. */
export default function AutoSearches({ form, onRun }) {
  const { toast } = useStore();
  const [list, setList] = useState([]);
  const [every, setEvery] = useState(1);
  const [busy, setBusy] = useState(false);
  const load = () => api.get('/api/auto-searches').then(setList).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, []);

  const create = async () => {
    if (!form.niches.length || ((form.scope || 'cidade') === 'cidade' && !form.city.trim())) return toast('Escolha os segmentos e onde buscar antes.');
    setBusy(true);
    try {
      setList(await api.post('/api/auto-searches', { ...form, everyDays: every, runNow: true }));
      toast('Busca automática criada. A primeira rodada já começou.');
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const patch = async (id, body) => { try { setList(await api.patch(`/api/auto-searches/${id}`, body)); } catch (e) { toast(e.message); } };
  const remove = async (id) => { try { setList(await api.del(`/api/auto-searches/${id}`)); toast('Busca automática removida.'); } catch (e) { toast(e.message); } };
  const runNow = async (id) => { try { const { searchId } = await api.post(`/api/auto-searches/${id}/run`); onRun?.(searchId); } catch (e) { toast(e.message); } };

  return (
    <section className="auto-box" aria-label="Buscas automáticas">
      <div className="auto-head">
        <div>
          <b><Repeat size={15} strokeWidth={1.75} /> Buscas automáticas</b>
          <span className="faint">Repetem a busca sozinhas e trazem as empresas novas para a Fila de hoje, com aviso em Alertas.</span>
        </div>
        <div className="auto-new">
          <select className="select" value={every} onChange={(e) => setEvery(Number(e.target.value))} aria-label="Frequência">
            {EVERY.map(([d, l]) => <option key={d} value={d}>{l}</option>)}
          </select>
          <button type="button" className="btn" onClick={create} disabled={busy}><Repeat size={14} strokeWidth={1.75} />Repetir esta busca</button>
        </div>
      </div>
      {list.length > 0 && (
        <ul className="auto-list">
          {list.map((a) => (
            <li key={a.id} className={a.active ? '' : 'off'}>
              <label className="switch-line" title={a.active ? 'Pausar' : 'Ativar'}>
                <input type="checkbox" checked={a.active} onChange={(e) => patch(a.id, { active: e.target.checked })} />
              </label>
              <div className="auto-info">
                <span className="n">{a.label}</span>
                <span className="faint">
                  <select className="inline-select" value={a.everyDays} onChange={(e) => patch(a.id, { everyDays: Number(e.target.value) })} aria-label="Frequência">
                    {EVERY.map(([d, l]) => <option key={d} value={d}>{l}</option>)}
                  </select>
                  {a.lastRunAt ? ` · última ${relTime(`${a.lastRunAt.replace(' ', 'T')}Z`)}: ${fmtInt(a.lastNew)} novas` : ' · ainda não rodou'}
                  {a.totalNew ? ` · ${fmtInt(a.totalNew)} no total` : ''}
                </span>
              </div>
              <button type="button" className="btn ghost sm icon" onClick={() => runNow(a.id)} title="Rodar agora" aria-label="Rodar agora"><Play size={14} strokeWidth={1.75} /></button>
              <button type="button" className="btn ghost sm icon" onClick={() => remove(a.id)} title="Remover" aria-label="Remover"><Trash2 size={14} strokeWidth={1.75} /></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
