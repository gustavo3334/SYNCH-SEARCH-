// Endereço público do app (para os links do Raio-X, do relatório e da agenda abrirem fora da rede).
import { getSetting } from './db.js';

export function publicBase() {
  // No Render, o endereço público vem pronto em RENDER_EXTERNAL_URL.
  const u = String(getSetting('publicUrl', '') || process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  return /^https?:\/\//.test(u) ? u : null;
}
