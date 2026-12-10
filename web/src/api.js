// Cliente da API. A sessão vai no cookie (httpOnly); quem é o vendedor vem do login.
// Mantidos por compatibilidade: o vendedor ativo agora é sempre quem está logado.
export function getSeller() { return ''; }
export function setSeller() {}

async function req(method, url, body) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 60_000); // nenhum botão fica girando para sempre
  try {
    res = await fetch(url, { method, headers, credentials: 'same-origin', body: body !== undefined ? JSON.stringify(body) : undefined, signal: ctl.signal });
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'O servidor demorou demais para responder. Tente de novo.' : 'Sem conexão com o servidor. Ele está rodando?');
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !url.startsWith('/api/auth/login')) window.dispatchEvent(new Event('synch:logged-out'));
  if (res.status === 403 && data.mustChange) window.dispatchEvent(new Event('synch:must-change'));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data;
}

export const api = {
  get: (u) => req('GET', u),
  post: (u, b = {}) => req('POST', u, b),
  put: (u, b = {}) => req('PUT', u, b),
  patch: (u, b = {}) => req('PATCH', u, b),
  del: (u) => req('DELETE', u),
};

export function qs(obj) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    p.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}
