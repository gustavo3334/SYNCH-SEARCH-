import React, { useEffect, useRef, useState } from 'react';
import { Upload, Trash2, Copy, AlertTriangle, ListChecks, Search } from 'lucide-react';
import { api } from '../api.js';
import { useStore } from '../store.jsx';
import { contrastRatio, onAccentFor } from '../format.js';
import BrandMark from './BrandMark.jsx';

const RADIUS = [{ id: 'reto', label: 'Retos' }, { id: 'padrao', label: 'Padrão' }, { id: 'arredondado', label: 'Arredondados' }];
const DEFAULT_ACCENT = { escuro: '#7c5cff', claro: '#5b3df5' };
const LOCAL_FONTS = ['Fira Sans', 'Inter'];
const fontVar = (f) => (f === 'Fira Sans' ? "'Fira Sans'" : f === 'Inter' ? "'Inter Variable'" : `'${f}'`);

/** Identidade visual do cliente (white label), com prévia ao vivo antes de salvar. */
export default function BrandEditor({ settings, reload }) {
  const { toast, setBrandLive, refreshMeta } = useStore();
  const saved = settings.brand;
  const [d, setD] = useState(() => ({ name: saved.name, theme: saved.theme, accent: saved.accent, font: saved.font, radius: saved.radius, platform: saved.platform, showBy: saved.showBy !== false }));
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  useEffect(() => { setD({ name: saved.name, theme: saved.theme, accent: saved.accent, font: saved.font, radius: saved.radius, platform: saved.platform, showBy: saved.showBy !== false }); }, [saved.accountId, saved.logoUrl, saved.platform, saved.showBy]);

  const set = (patch) => setD((x) => ({ ...x, ...patch }));
  const platformDirty = d.platform.trim() !== saved.platform || d.showBy !== (saved.showBy !== false);
  const dirty = platformDirty || ['name', 'theme', 'accent', 'font', 'radius'].some((k) => d[k] !== saved[k]);
  const bg = d.theme === 'claro' ? '#f2f3ef' : '#191b1e';
  const ratio = /^#[0-9a-f]{6}$/i.test(d.accent) ? contrastRatio(d.accent, bg) : 0;
  const preview = { ...saved, ...d, platform: d.platform.trim() || saved.platform, isDefault: false, onAccent: /^#[0-9a-f]{6}$/i.test(d.accent) ? onAccentFor(d.accent) : '#000' };
  const fontUrl = settings.fonts?.find((f) => f.id === d.font) && !LOCAL_FONTS.includes(d.font) ? `https://fonts.googleapis.com/css2?family=${encodeURIComponent(d.font)}:wght@400;600;700&display=swap` : null;

  const save = async () => {
    if (!/^#[0-9a-f]{6}$/i.test(d.accent)) return toast('Cor principal inválida. Use o formato #RRGGBB.');
    setBusy(true);
    try {
      if (platformDirty) await api.put('/api/admin/platform', { name: d.platform.trim(), showBy: d.showBy });
      const { platform, showBy, ...brand } = d;
      const b = await api.put(`/api/admin/accounts/${saved.accountId}/brand`, brand);
      setBrandLive(b); toast('Identidade visual salva. Já está valendo para todos desta conta.'); reload(); refreshMeta();
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const upload = (file) => {
    if (!file) return;
    if (file.size > 400 * 1024) return toast('O logo passa de 400 KB. Exporte numa resolução menor (até 600 px de largura basta).');
    const r = new FileReader();
    r.onload = async () => {
      setBusy(true);
      try { const b = await api.post(`/api/admin/accounts/${saved.accountId}/logo`, { dataUrl: r.result }); setBrandLive(b); toast('Logo atualizado.'); reload(); }
      catch (e) { toast(e.message); } finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
    };
    r.readAsDataURL(file);
  };
  const removeLogo = async () => {
    setBusy(true);
    try { const b = await api.post(`/api/admin/accounts/${saved.accountId}/logo`, { dataUrl: null }); setBrandLive(b); reload(); } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const loginUrl = settings.loginUrl?.startsWith('/') ? `${window.location.origin}${settings.loginUrl}` : settings.loginUrl;

  return (
    <section className="card-box">
      <header>
        <h2>Identidade visual</h2>
        <p>Logo, cores, fonte e cantos valem para todo o sistema desta conta, inclusive a tela de login, o Raio-X, o relatório mensal e a proposta. {saved.showBy !== false ? <> Embaixo do logo aparece "by {saved.platform}".</> : null}</p>
      </header>
      <div className="content">
        <div className="brand-editor">
          <div className="brand-fields">
            <label className="field"><span>Nome do cliente (aparece no menu, nas mensagens de abordagem e nas propostas)</span>
              <input className="input" value={d.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} />
            </label>
            <div className="field"><span>Nome da plataforma (assinatura embaixo do logo)</span>
              <input className="input" value={d.platform} maxLength={40} placeholder="Ex.: o nome da sua empresa" onChange={(e) => set({ platform: e.target.value })} />
              <label className="check-line"><input type="checkbox" checked={d.showBy} onChange={(e) => set({ showBy: e.target.checked })} /> Mostrar "by {d.platform.trim() || saved.platform}" embaixo do logo</label>
              <small className="hint">Vale para todas as contas: é o nome do seu produto. Desmarque para o cliente ver só a marca dele.</small>
            </div>
            <div className="field"><span>Logo</span>
              <div className="logo-row">
                <div className="logo-box" data-theme={d.theme}>{saved.logoUrl ? <img src={saved.logoUrl} alt="Logo atual" /> : <span className="faint">Sem logo</span>}</div>
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={(e) => upload(e.target.files?.[0])} />
                <button type="button" className="btn" disabled={busy} onClick={() => fileRef.current?.click()}><Upload size={14} strokeWidth={1.75} />{saved.logoUrl ? 'Trocar logo' : 'Enviar logo'}</button>
                {saved.logoUrl && <button type="button" className="btn ghost icon" disabled={busy} onClick={removeLogo} title="Remover logo" aria-label="Remover logo"><Trash2 size={14} strokeWidth={1.75} /></button>}
              </div>
              <small className="hint">PNG com fundo transparente ou SVG, até 400 KB. Use a versão do logo que funciona sobre fundo {d.theme === 'claro' ? 'claro' : 'escuro'}.</small>
            </div>
            <div className="field"><span>Tema</span>
              <div className="seg">
                {['escuro', 'claro'].map((t) => <button type="button" key={t} aria-pressed={d.theme === t} onClick={() => set({ theme: t, accent: d.accent === DEFAULT_ACCENT[d.theme] ? DEFAULT_ACCENT[t] : d.accent })}>{t === 'escuro' ? 'Escuro' : 'Claro'}</button>)}
              </div>
            </div>
            <div className="field"><span>Cor principal (botões, seleção, destaques)</span>
              <div className="color-row">
                <input type="color" value={/^#[0-9a-f]{6}$/i.test(d.accent) ? d.accent : '#ffffff'} onChange={(e) => set({ accent: e.target.value })} aria-label="Escolher cor" />
                <input className="input num" value={d.accent} maxLength={7} onChange={(e) => set({ accent: e.target.value.trim() })} aria-label="Código da cor" />
                <button type="button" className="btn ghost sm" onClick={() => set({ accent: DEFAULT_ACCENT[d.theme] })}>Padrão</button>
              </div>
              {ratio > 0 && ratio < 3 && <small className="inline-err"><AlertTriangle size={13} strokeWidth={1.75} /> Pouco contraste com o fundo {d.theme} ({ratio.toFixed(1)}:1). Botões e seleção vão ficar difíceis de ver; escolha um tom mais {d.theme === 'claro' ? 'escuro' : 'claro'}.</small>}
            </div>
            <div className="font-radius">
              <label className="field"><span>Fonte</span>
                <select className="select" value={d.font} onChange={(e) => set({ font: e.target.value })}>
                  {settings.fonts?.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                </select>
              </label>
              <div className="field"><span>Cantos</span>
                <div className="seg">{RADIUS.map((r) => <button type="button" key={r.id} aria-pressed={d.radius === r.id} onClick={() => set({ radius: r.id })}>{r.label}</button>)}</div>
              </div>
            </div>
            {!LOCAL_FONTS.includes(d.font) && <small className="hint">Esta fonte vem do Google Fonts e precisa de internet. Sem internet, o sistema usa a Fira Sans.</small>}
            <div className="tool-row">
              <button type="button" className="btn primary" disabled={!dirty || busy} onClick={save}>Salvar identidade visual</button>
              {dirty && <button type="button" className="btn ghost" onClick={() => setD({ name: saved.name, theme: saved.theme, accent: saved.accent, font: saved.font, radius: saved.radius })}>Descartar</button>}
            </div>
          </div>

          <div className="brand-preview-wrap">
            {fontUrl && <link rel="stylesheet" href={fontUrl} />}
            <div className="brand-preview" data-theme={d.theme} data-radius={d.radius}
              style={{ '--accent': /^#[0-9a-f]{6}$/i.test(d.accent) ? d.accent : undefined, '--on-accent': preview.onAccent, '--font': fontVar(d.font), '--font-display': d.font === 'Fira Sans' ? "'Bitter'" : fontVar(d.font) }}>
              <div className="bp-side">
                <BrandMark brand={{ ...preview, name: d.name }} />
                <span className="nav-item" aria-current="page"><ListChecks size={15} strokeWidth={1.75} />Fila de hoje<span className="nav-badge">4</span></span>
                <span className="nav-item"><Search size={15} strokeWidth={1.75} />Prospectar</span>
              </div>
              <div className="bp-main">
                <b className="bp-title">Fila de hoje</b>
                <div className="bp-row"><span className="score quente">89</span><span className="biz"><b>Clínica Sorriso</b><span>Dentistas, Barra</span></span></div>
                <div className="bp-row"><span className="score morno">62</span><span className="biz"><b>Pet Shop Amigo</b><span>Pet shops, Pituba</span></span></div>
                <div className="tool-row"><span className="btn primary sm">Abordar</span><span className="btn sm">Pular</span></div>
              </div>
            </div>
            <p className="hint">Prévia. As cores de temperatura (quente, morno, frio) e de ganho e perda não mudam: elas são a linguagem do produto.</p>
          </div>
        </div>

        <div className="field"><span>Endereço de login deste cliente</span>
          <div className="color-row">
            <input className="input" readOnly value={loginUrl} onFocus={(e) => e.target.select()} aria-label="Endereço de login" />
            <button type="button" className="btn" onClick={() => { navigator.clipboard?.writeText(loginUrl); toast('Endereço copiado.'); }}><Copy size={14} strokeWidth={1.75} />Copiar</button>
          </div>
          <small className="hint">Quem abre por esse endereço já vê a tela de login com a marca do cliente. O navegador lembra o cliente nas próximas visitas.</small>
        </div>
      </div>
    </section>
  );
}
