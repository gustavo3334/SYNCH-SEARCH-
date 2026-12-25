import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Sparkles, Check, Copy, ExternalLink, Send, Palette } from 'lucide-react';
import { api } from '../api.js';
import { useStore } from '../store.jsx';

/** Miniatura viva: o site de verdade, renderizado num iframe e reduzido. */
export function Thumb({ src, title, width = 1280 }) {
  const [loaded, setLoaded] = useState(false);
  const [scale, setScale] = useState(0.22);
  const box = useRef(null);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setScale(e.contentRect.width / width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);
  useEffect(() => { setLoaded(false); }, [src]);
  return (
    <div ref={box} className={`sp-thumb${loaded ? ' on' : ''}`}>
      <iframe src={`${src}${src.includes('?') ? '&' : '?'}thumb=1`} title={title} loading="lazy" tabIndex={-1} aria-hidden="true" onLoad={() => setLoaded(true)}
        style={{ width, height: Math.round(width * 0.68), transform: `scale(${scale})` }} />
      {!loaded && <span className="sp-load">Montando a prévia…</span>}
    </div>
  );
}

/**
 * Escolha do modelo de site para a empresa do lead. As miniaturas já vêm com o nome, o segmento,
 * as cores e as fotos da empresa. Ao confirmar, o site é publicado num link e a mensagem de
 * WhatsApp fica pronta para enviar.
 */
export default function SitePicker({ lead, onClose, onDone }) {
  const { toast } = useStore();
  const [info, setInfo] = useState(null);
  const [tab, setTab] = useState('rec');
  const [pick, setPick] = useState(null);
  const [accent, setAccent] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  useEffect(() => {
    api.get(`/api/leads/${lead.id}/sites`).then((r) => {
      setInfo(r);
      setPick(r.current?.template || r.recommended[0] || r.all[0].id);
      setAccent(r.current?.accent || '');
    }).catch((e) => toast(e.message));
  }, [lead.id]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const list = useMemo(() => (!info ? [] : tab === 'rec' ? info.all.filter((t) => t.recommended) : info.all), [info, tab]);
  const swatches = useMemo(() => {
    const base = info?.palette?.[2];
    return [...new Set([base, '#ff5a1f', '#e0457b', '#7c3aed', '#2563eb', '#0f8c7e', '#16a34a', '#eab308', '#111111'].filter(Boolean))];
  }, [info]);
  const q = accent ? `?accent=${encodeURIComponent(accent)}` : '';
  const chosen = info?.all.find((t) => t.id === pick);

  const confirm = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/api/leads/${lead.id}/site`, { template: pick, accent: accent || null });
      setDone(r);
      onDone?.(r);
    } catch (e) { toast(e.message, { ms: 7000 }); }
    finally { setBusy(false); }
  };
  const copy = (text, msg) => { navigator.clipboard?.writeText(text); toast(msg); };

  return createPortal((
    <div className="sp-back" role="dialog" aria-modal="true" aria-labelledby="sp-title" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sp">
        <header className="sp-head">
          <div>
            <h2 id="sp-title">Escolha o modelo do site de {lead.name}</h2>
            <p>As miniaturas já estão com o nome, as cores e as fotos da empresa. Escolha um e confirme.</p>
          </div>
          <button className="btn ghost icon" onClick={onClose} aria-label="Fechar"><X size={18} strokeWidth={1.75} /></button>
        </header>

        {done ? (
          <div className="sp-done">
            <div className="sp-done-pic"><Thumb src={`${done.path}?preview=1`} title="Site publicado" /></div>
            <div className="sp-done-tx">
              <span className="sp-badge"><Check size={14} strokeWidth={2.25} />Site publicado</span>
              <h3>O site de {lead.name} está no ar</h3>
              <p className="muted">Quando a empresa abrir o link, você recebe um alerta. Na página tem o botão "Quero este site", que chama você no WhatsApp.</p>
              <div className="sp-link"><span>{done.url}</span><button className="btn sm" onClick={() => copy(done.url, 'Link copiado.')}><Copy size={14} strokeWidth={1.75} />Copiar</button></div>
              <label className="field"><span>Mensagem pronta</span>
                <textarea className="textarea" rows={6} readOnly value={done.message} />
              </label>
              <div className="sp-actions">
                {done.waUrl
                  ? <a className="btn primary sp-glow" href={done.waUrl} target="_blank" rel="noreferrer"><Send size={15} strokeWidth={2} />Enviar pelo WhatsApp</a>
                  : <button className="btn primary sp-glow" onClick={() => copy(done.message, 'Mensagem copiada. O número é fixo: ligue e peça um WhatsApp para enviar.')}><Copy size={15} strokeWidth={2} />Copiar mensagem</button>}
                <a className="btn" href={`${done.path}?preview=1`} target="_blank" rel="noreferrer"><ExternalLink size={14} strokeWidth={1.75} />Abrir o site</a>
                <button className="btn ghost" onClick={() => setDone(null)}>Trocar de modelo</button>
              </div>
            </div>
          </div>
        ) : !info ? (
          <div className="sp-empty">Carregando os modelos…</div>
        ) : (
          <>
            <div className="sp-bar">
              <div className="sp-tabs" role="tablist">
                <button role="tab" aria-selected={tab === 'rec'} className={tab === 'rec' ? 'on' : ''} onClick={() => setTab('rec')}><Sparkles size={14} strokeWidth={2} />Indicados para {info.nicheLabel?.split('(')[0].trim().toLowerCase() || 'este segmento'}</button>
                <button role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>Todos ({info.all.length})</button>
              </div>
              <div className="sp-colors" role="radiogroup" aria-label="Cor principal do site">
                <Palette size={15} strokeWidth={1.75} />
                <button role="radio" aria-checked={!accent} className={`sw auto${!accent ? ' on' : ''}`} onClick={() => setAccent('')} title="Cores do segmento">Auto</button>
                {swatches.map((c) => <button key={c} role="radio" aria-checked={accent === c} className={`sw${accent === c ? ' on' : ''}`} style={{ background: c }} onClick={() => setAccent(c)} aria-label={`Cor ${c}`} />)}
              </div>
            </div>
            <div className="sp-grid">
              {list.map((t) => (
                <button key={t.id} className={`sp-card${pick === t.id ? ' on' : ''}`} onClick={() => setPick(t.id)} aria-pressed={pick === t.id}>
                  <Thumb src={`/api/leads/${lead.id}/site-preview/${t.id}${q}`} title={`Modelo ${t.name}`} />
                  <span className="sp-meta"><b>{t.name}</b><small>{t.desc}</small></span>
                  {pick === t.id && <span className="sp-check"><Check size={14} strokeWidth={2.5} /></span>}
                </button>
              ))}
            </div>
            <footer className="sp-foot">
              <span>Modelo escolhido: <b>{chosen?.name}</b>{info.current ? <span className="muted"> · este lead já tem um site; confirmar troca o modelo no mesmo link</span> : null}</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <a className="btn" href={`/api/leads/${lead.id}/site-preview/${pick}${q}`} target="_blank" rel="noreferrer"><ExternalLink size={14} strokeWidth={1.75} />Ver em tela cheia</a>
                <button className="btn primary sp-glow" onClick={confirm} disabled={busy || !pick}><Sparkles size={15} strokeWidth={2} />{busy ? 'Publicando…' : 'Confirmar e criar o site'}</button>
              </div>
            </footer>
          </>
        )}
      </div>
    </div>
  ), document.body);
}
