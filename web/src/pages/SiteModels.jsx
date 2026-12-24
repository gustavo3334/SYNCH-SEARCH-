import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Sparkles } from 'lucide-react';
import { api } from '../api.js';
import { useStore } from '../store.jsx';
import { Thumb } from '../components/SitePicker.jsx';

/** Biblioteca: todos os modelos de site, por segmento, com uma empresa de exemplo. */
export default function SiteModels() {
  const { toast } = useStore();
  const [data, setData] = useState(null);
  const [niche, setNiche] = useState(() => { try { return localStorage.getItem('synch.modelNiche') || 'lanchonete'; } catch { return 'lanchonete'; } });
  const [name, setName] = useState('');
  const [typed, setTyped] = useState('');
  const [onlyRec, setOnlyRec] = useState(true);
  useEffect(() => { api.get('/api/site-samples').then(setData).catch((e) => toast(e.message)); }, []);
  useEffect(() => { try { localStorage.setItem('synch.modelNiche', niche); } catch { /* sem armazenamento */ } }, [niche]);
  useEffect(() => { const t = setTimeout(() => setName(typed.trim()), 500); return () => clearTimeout(t); }, [typed]);
  const groups = useMemo(() => {
    const g = {};
    for (const n of data?.niches || []) (g[n.group] = g[n.group] || []).push(n);
    return g;
  }, [data]);
  const cur = data?.niches.find((n) => n.id === niche);
  const list = (data?.templates || []).filter((t) => !onlyRec || cur?.recommended.includes(t.id));
  const q = name ? `?name=${encodeURIComponent(name)}` : '';
  return (
    <>
      <div className="page-head">
        <h1>Modelos de site</h1>
        <div className="sub">Veja os modelos de cada segmento. No lead, eles já saem com o nome, as cores, as fotos e o WhatsApp da empresa.</div>
      </div>
      <div className="page-body">
        <div className="models-bar">
          <label className="field"><span>Segmento</span>
            <select className="select" value={niche} onChange={(e) => setNiche(e.target.value)}>
              {Object.entries(groups).map(([g, ns]) => <optgroup key={g} label={g}>{ns.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}</optgroup>)}
            </select>
          </label>
          <label className="field"><span>Nome de exemplo</span>
            <input className="input" value={typed} maxLength={60} placeholder="Sua Empresa" onChange={(e) => setTyped(e.target.value)} />
          </label>
          <div className="seg" role="group" aria-label="Quais modelos">
            <button aria-pressed={onlyRec} onClick={() => setOnlyRec(true)}><Sparkles size={14} strokeWidth={2} />Indicados ({cur?.recommended.length || 0})</button>
            <button aria-pressed={!onlyRec} onClick={() => setOnlyRec(false)}>Todos ({data?.templates.length || 0})</button>
          </div>
        </div>
        <div className="models-grid">
          {cur && list.map((t) => (
            <article key={`${niche}-${t.id}`} className="sp-card models-card">
              <Thumb src={`/api/site-samples/${niche}/${t.id}${q}`} title={`Modelo ${t.name}`} />
              <span className="sp-meta"><b>{t.name}</b><small>{t.desc}</small></span>
              <a className="btn sm" href={`/api/site-samples/${niche}/${t.id}${q}`} target="_blank" rel="noreferrer"><ExternalLink size={13} strokeWidth={1.75} />Abrir em tela cheia</a>
            </article>
          ))}
        </div>
      </div>
    </>
  );
}
