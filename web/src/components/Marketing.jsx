import React, { useState } from 'react';
import { MapPinned, ScanSearch, FileChartColumn, Copy, ExternalLink, RefreshCw, Star } from 'lucide-react';
import { api } from '../api.js';
import { useStore } from '../store.jsx';
import { fmtInt, relTime } from '../format.js';

const TRACKERS = [['metaPixel', 'Pixel do Meta'], ['ga4', 'GA4'], ['gtm', 'Tag Manager'], ['googleAds', 'Google Ads'], ['tiktok', 'TikTok'], ['clarity', 'Clarity'], ['hotjar', 'Hotjar']];
const tone = (pct) => (pct >= 70 ? 'pos' : pct >= 40 ? 'warm' : 'hot');

/** Presença digital para agências: nota, medição, Maps contra concorrentes, Raio-X e relatório mensal. */
export default function Marketing({ lead, onChanged }) {
  const { toast } = useStore();
  const [busy, setBusy] = useState('');
  const mk = lead.marketing;
  if (!mk) return null;
  const pr = mk.presence;
  const rank = mk.mapsRank;
  const gbp = mk.gbp;
  const t = lead.audit?.tracking;
  const working = ['ok', 'weak'].includes(lead.audit?.kind);
  const igHandle = t?.instagramHandle || String(lead.instagram || '').match(/(?:instagram\.com\/|@)?([a-z0-9._]{2,30})\/?$/i)?.[1] || null;
  const ig = igHandle || t?.instagram || (lead.audit?.kind === 'social' && lead.audit?.platform === 'Instagram') ? { handle: igHandle, linked: Boolean(t?.instagram) } : null;

  const run = async (kind, fn) => {
    setBusy(kind);
    try { await fn(); onChanged(); } catch (e) { toast(e.message, { ms: 6000 }); } finally { setBusy(''); }
  };
  const refresh = () => run('mk', async () => {
    const r = await api.post(`/api/leads/${lead.id}/marketing`);
    toast(r.warning || 'Perfil do Google e posição no Maps atualizados.');
  });
  const raiox = () => run('raiox', async () => {
    const r = await api.post(`/api/leads/${lead.id}/raiox`);
    if (r.url) { navigator.clipboard?.writeText(r.url); toast(r.warning || `Raio-X pronto (nota ${r.raiox.score}). Link copiado.`, { ms: 6000 }); }
    else toast(r.warning || 'Raio-X pronto.', { ms: 6000 });
    window.open(`${r.path}?preview=1`, '_blank', 'noopener');
  });
  const report = () => run('report', async () => {
    const r = await api.post(`/api/leads/${lead.id}/report`);
    toast(r.worse.length ? `Relatório gerado. Atenção: ${r.worse[0].toLowerCase()}.` : 'Relatório do mês gerado.', { ms: 6000 });
    window.open(r.path, '_blank', 'noopener');
  });
  const copy = (url) => { navigator.clipboard?.writeText(url); toast('Link copiado.'); };

  return (
    <div className="section mk">
      <h3>
        Marketing digital
        {mk.hasGoogleKey && (
          <span className="right"><button className="btn ghost sm icon" onClick={refresh} disabled={busy === 'mk'} title="Atualizar Perfil do Google e posição no Maps"><RefreshCw size={14} strokeWidth={1.75} className={busy === 'mk' ? 'spin' : ''} /></button></span>
        )}
      </h3>

      <div className="mk-score">
        <div className={`mk-num ${tone(pr.score)}`}><b className="num">{pr.score}</b><span>de 100</span></div>
        <div>
          <div className="mk-level">Presença {pr.level.toLowerCase()}</div>
          <p className="faint hint" style={{ marginTop: 2 }}>O que o cliente vê ao procurar a empresa no Google.{pr.parts.length < 4 ? ' Algumas partes ainda não foram medidas.' : ''}</p>
        </div>
      </div>
      <ul className="mk-parts">
        {pr.parts.map((p) => {
          const pct = Math.round((p.points / p.max) * 100);
          return (
            <li key={p.key} title={p.detail}>
              <span className="l">{p.label}</span>
              <span className="bar"><i className={tone(pct)} style={{ width: `${pct}%` }} /></span>
              <span className="v num">{p.points}/{p.max}</span>
              <span className="d">{p.detail}</span>
            </li>
          );
        })}
      </ul>

      {working && t && (
        <div className="mk-block">
          <div className="mk-label">Medição no site</div>
          <div className="mk-chips">
            {TRACKERS.map(([k, label]) => (t[k] ? <span key={k} className="chip ok">{label}</span> : null))}
            {!t.any && <span className="chip broken">Sem Pixel e sem Analytics</span>}
            {t.any && !t.metaPixel && <span className="chip need">Sem Pixel do Meta</span>}
            {t.any && !t.analytics && <span className="chip need">Sem Analytics</span>}
          </div>
        </div>
      )}

      {working && (lead.audit?.hasWhats != null || lead.audit?.hasForm != null) && (
        <div className="mk-block">
          <div className="mk-label">Site pronto para anúncio</div>
          <div className="mk-chips">
            <span className={`chip ${lead.audit.hasWhats ? 'ok' : 'need'}`}>{lead.audit.hasWhats ? 'Botão de WhatsApp' : 'Sem botão de WhatsApp'}</span>
            <span className={`chip ${lead.audit.hasForm ? 'ok' : 'need'}`}>{lead.audit.hasForm ? 'Formulário' : 'Sem formulário'}</span>
            {lead.audit.hasTel && <span className="chip ok">Telefone clicável</span>}
          </div>
        </div>
      )}

      {ig && (
        <div className="mk-block">
          <div className="mk-label">Instagram</div>
          <p className="mk-line">
            {ig.handle ? <a href={`https://instagram.com/${ig.handle}`} target="_blank" rel="noreferrer">@{ig.handle}</a> : 'Tem Instagram'}
            {ig.linked ? ', ligado ao site.' : working ? ', mas o site não leva até ele.' : ', sem site próprio.'}
          </p>
        </div>
      )}

      <div className="mk-block">
        <div className="mk-label">Google Maps</div>
        {rank ? (
          <>
            <p className="mk-rank">
              {rank.position ? <><b className="num">{rank.position}º</b> em “{rank.query}”</> : <>Fora dos {rank.total} primeiros em “{rank.query}”</>}
              <span className="faint"> · {relTime(rank.checkedAt)}</span>
            </p>
            {rank.top?.length > 0 && (
              <ol className="mk-top">
                {rank.top.map((c) => (
                  <li key={`${c.position}-${c.name}`}>
                    <span className="num faint">{c.position}º</span>
                    <span className="n">{c.name}</span>
                    <span className="num faint">{c.rating != null ? <><Star size={11} strokeWidth={1.75} /> {String(c.rating).replace('.', ',')}</> : '—'} · {fmtInt(c.reviews)}</span>
                  </li>
                ))}
              </ol>
            )}
          </>
        ) : mk.hasGoogleKey ? (
          <button className="btn sm" onClick={refresh} disabled={busy === 'mk'}><MapPinned size={14} strokeWidth={1.75} />{busy === 'mk' ? 'Pesquisando…' : 'Ver posição contra os concorrentes'}</button>
        ) : <p className="faint hint">Posição no Maps indisponível nesta instalação.</p>}
      </div>

      {gbp && (gbp.missing.length > 0 || gbp.recentNegative?.length > 0) && (
        <div className="mk-block">
          <div className="mk-label">Perfil do Google</div>
          {gbp.missing.length > 0 && <p className="mk-line">Falta {gbp.missing.join(', ')}.</p>}
          {gbp.recentNegative?.map((r, i) => (
            <blockquote key={i} className="mk-review"><span className="num">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span> {r.text || 'sem comentário'}<span className="faint"> · {relTime(r.at)}</span></blockquote>
          ))}
        </div>
      )}

      {pr.opportunities.length > 0 && (
        <div className="mk-block">
          <div className="mk-label">Oportunidades para a conversa</div>
          <ul className="mk-ops">{pr.opportunities.map((o) => <li key={o.title}><b>{o.title}.</b> {o.text}</li>)}</ul>
        </div>
      )}

      <div className="tool-row" style={{ marginTop: 12 }}>
        <button className="btn" onClick={raiox} disabled={busy === 'raiox'}><ScanSearch size={15} strokeWidth={1.75} />{busy === 'raiox' ? 'Montando…' : mk.raiox ? 'Atualizar Raio-X' : 'Gerar Raio-X digital'}</button>
        {mk.raiox && <a className="btn ghost" href={`${mk.raiox.path}?preview=1`} target="_blank" rel="noreferrer">Abrir <ExternalLink size={11} strokeWidth={1.75} /></a>}
        {mk.raiox?.url && <button className="btn ghost" onClick={() => copy(mk.raiox.url)}><Copy size={14} strokeWidth={1.75} />Copiar link</button>}
      </div>
      <p className="faint hint">
        {mk.raiox ? `Nota ${mk.raiox.score} no último Raio-X, ${relTime(mk.raiox.at)}. ` : 'Página com a sua marca, com nota, concorrentes e oportunidades, para mandar ao lead. '}
        Quando o lead abrir o link, você recebe um aviso.
        {mk.raiox && !mk.raiox.url ? ' O link fica disponível quando o sistema estiver publicado na internet.' : ''}
      </p>

      {mk.report && (
        <>
          <div className="tool-row" style={{ marginTop: 12 }}>
            <button className="btn" onClick={report} disabled={busy === 'report'}><FileChartColumn size={15} strokeWidth={1.75} />{busy === 'report' ? 'Medindo…' : 'Gerar relatório do mês'}</button>
            {mk.report.count > 0 && <a className="btn ghost" href={mk.report.path} target="_blank" rel="noreferrer">Abrir <ExternalLink size={11} strokeWidth={1.75} /></a>}
            {mk.report.count > 0 && mk.report.url && <button className="btn ghost" onClick={() => copy(mk.report.url)}><Copy size={14} strokeWidth={1.75} />Copiar link</button>}
          </div>
          <p className="faint hint">
            {mk.report.count ? `${mk.report.count} ${mk.report.count === 1 ? 'medição' : 'medições'}, a última ${relTime(mk.report.last?.at)}. ` : ''}
            O app mede este cliente todo mês e avisa se ele piorar no Maps, na nota ou no site.
          </p>
        </>
      )}
    </div>
  );
}
