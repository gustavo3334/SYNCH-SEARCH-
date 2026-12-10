import React, { useEffect, useState } from 'react';
import { Search, Bot, UserRound } from 'lucide-react';
import { api, qs } from '../api.js';
import { useStore } from '../store.jsx';
import { fmtInt, fmtMoney } from '../format.js';

const pct = (v) => (v == null ? '—' : `${Math.round(v * 100)}%`);

function Funnel({ steps }) {
  const top = Math.max(1, steps[0]?.n || 0);
  return (
    <div className="funnel">
      {steps.map((s, i) => (
        <div className="funnel-row" key={s.id}>
          <span className="lbl">{s.label}</span>
          <span className="bar"><i style={{ width: `${Math.max(2, (s.n / top) * 100)}%` }} /></span>
          <span className="n num">{fmtInt(s.n)}</span>
          <span className="faint num conv">{i > 0 && steps[i - 1].n ? pct(s.n / steps[i - 1].n) : ''}</span>
        </div>
      ))}
    </div>
  );
}

function RateTable({ title, rows, first = 'Segmento' }) {
  if (!rows?.length) return null;
  return (
    <section className="card-box">
      <header><h2>{title}</h2></header>
      <div className="content" style={{ padding: 0 }}>
        <table className="rate-table">
          <thead><tr><th>{first}</th><th className="num">Abordados</th><th className="num">Responderam</th><th className="num">Reunião</th><th className="num">Ganhos</th><th className="num">Valor</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td>{r.label}</td>
                <td className="num">{fmtInt(r.contacted)}</td>
                <td className="num">{fmtInt(r.replied)} <span className="faint">{pct(r.replyRate)}</span></td>
                <td className="num">{fmtInt(r.meetings)} <span className="faint">{pct(r.meetingRate)}</span></td>
                <td className="num">{fmtInt(r.won)} <span className="faint">{pct(r.winRate)}</span></td>
                <td className="num">{r.value ? fmtMoney(r.value) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function Results() {
  const { meta, toast } = useStore();
  const [days, setDays] = useState(90);
  const [data, setData] = useState(null);
  const [look, setLook] = useState(null);
  useEffect(() => { api.get(`/api/stats${qs({ days })}`).then(setData).catch((e) => toast(e.message)); }, [days]);
  useEffect(() => { api.get('/api/insights/lookalike').then(setLook).catch(() => {}); }, []);

  const searchLookalike = () => {
    sessionStorage.setItem('synch.preset', JSON.stringify({ niches: look.niches.map((n) => n.id).filter((id) => meta?.niches?.some((x) => x.id === id)).slice(0, 8) }));
    window.location.hash = '#/prospectar';
    window.dispatchEvent(new Event('synch:preset'));
  };

  const t = data?.totals;
  const maxRev = Math.max(1, ...(data?.revenue || []).map((r) => r.value));
  return (
    <>
      <div className="page-head">
        <h1>Resultados</h1>
        <span className="sub">O que está funcionando: de onde vêm as reuniões e os contratos.</span>
        <div className="seg" role="group" aria-label="Período" style={{ marginLeft: 'auto' }}>
          {[30, 90, 365].map((d) => <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>{d === 365 ? '12 meses' : `${d} dias`}</button>)}
        </div>
      </div>
      <div className="page-body">
        {!data ? <div className="empty"><div className="spinner" /></div> : (
          <div className="results-grid">
            <div className="kpis">
              <div className="kpi"><span>Abordados</span><b className="num">{fmtInt(t.contacted)}</b></div>
              <div className="kpi"><span>Taxa de resposta</span><b className="num">{pct(t.replyRate)}</b></div>
              <div className="kpi"><span>Reuniões</span><b className="num">{fmtInt(t.meetings)}</b><small>{t.meetingsAhead ? `${t.meetingsAhead} ${t.meetingsAhead === 1 ? 'marcada' : 'marcadas'} nos próximos dias` : ''}</small></div>
              <div className="kpi"><span>Ganhos</span><b className="num">{fmtInt(t.won)}</b><small>{pct(t.winRate)} dos abordados</small></div>
              <div className="kpi"><span>Faturado</span><b className="num">{fmtMoney(t.wonValue)}</b></div>
              <div className="kpi"><span>Tempo até responder</span><b className="num">{t.medianReplyHours == null ? '—' : t.medianReplyHours < 1 ? `${Math.round(t.medianReplyHours * 60)} min` : `${Math.round(t.medianReplyHours)} h`}</b><small>mediana</small></div>
            </div>

            <section className="card-box">
              <header><h2>Funil</h2><p>Quantos leads chegaram a cada etapa no período. A porcentagem compara com a etapa anterior.</p></header>
              <div className="content"><Funnel steps={data.funnel} /></div>
            </section>

            {look?.ready && (
              <section className="card-box lookalike">
                <header><h2>Quem mais fecha com vocês</h2><p>{look.text}</p></header>
                <div className="content" style={{ display: 'flex', flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  {look.niches.map((n) => <span className="chip" key={n.id}>{n.label} · {n.n}</span>)}
                  <span style={{ flex: 1 }} />
                  <button className="btn primary" onClick={searchLookalike}><Search size={15} strokeWidth={1.75} />Buscar parecidos em outra cidade</button>
                </div>
              </section>
            )}

            <section className="card-box">
              <header><h2>Teste A/B das mensagens</h2><p>O app usa mais a mensagem que mais gera resposta, mas continua testando as outras. Conta só abordagens com 2+ dias.</p></header>
              <div className="content" style={{ padding: 0 }}>
                <table className="rate-table">
                  <thead><tr><th>Mensagem</th><th className="num">Enviadas</th><th className="num">Responderam</th><th className="num">Taxa</th><th className="num">Reuniões</th></tr></thead>
                  <tbody>{data.byVariant.map((v) => (
                    <tr key={v.id}><td><b>{v.id}</b> · {v.label}</td><td className="num">{fmtInt(v.sent)}</td><td className="num">{fmtInt(v.replied)}</td><td className="num">{pct(v.rate)}</td><td className="num">{fmtInt(v.meetings)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </section>

            <section className="card-box">
              <header><h2>IA x humano</h2><p>Conversas em que o cliente respondeu: com a IA participando ou só com o vendedor.</p></header>
              <div className="content split2">
                {data.aiSplit.map((a) => (
                  <div className="kpi" key={a.who}>
                    <span>{a.who === 'ia' ? <><Bot size={14} strokeWidth={1.75} /> Com a IA</> : <><UserRound size={14} strokeWidth={1.75} /> Só humano</>}</span>
                    <b className="num">{pct(a.meetingRate)}</b>
                    <small>{fmtInt(a.meetings)} reuniões em {fmtInt(a.conversations)} conversas · {fmtInt(a.won)} ganhos</small>
                  </div>
                ))}
              </div>
            </section>

            <RateTable title="Por segmento" rows={data.byNiche} />
            <RateTable title="Por dor detectada" rows={data.byPain} first="Dor" />
            <RateTable title="Por vendedor" rows={data.byOwner} first="Vendedor" />

            {data.losses.length > 0 && (
              <section className="card-box">
                <header><h2>Por que perdemos</h2></header>
                <div className="content">
                  <Funnel steps={data.losses.map((l) => ({ id: l.id || 'x', label: l.label, n: l.n }))} />
                </div>
              </section>
            )}

            {data.revenue.length > 0 && (
              <section className="card-box">
                <header><h2>Contratos por mês</h2></header>
                <div className="content">
                  <div className="rev-chart">
                    {data.revenue.map((r) => (
                      <div className="rev-col" key={r.month} title={`${r.n} contratos · ${fmtMoney(r.value)}`}>
                        <span className="v num">{r.value ? fmtMoney(r.value) : r.n}</span>
                        <i style={{ height: `${Math.max(4, (r.value / maxRev) * 120)}px` }} />
                        <span className="m">{new Date(`${r.month}-15`).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' })}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </>
  );
}
