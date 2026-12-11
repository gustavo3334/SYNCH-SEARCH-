// Sugestões de cidade para o campo "Cidade" (Prospectar).
// Lista completa dos 5.570 municípios vem da API do IBGE na primeira vez e fica guardada em disco.
// Sem internet, usa a lista embutida com as capitais e as maiores cidades.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DATA_DIR, isMemory } from './db.js';

const BUILTIN = `Rio Branco AC|Maceió AL|Arapiraca AL|Manaus AM|Macapá AP|Salvador BA|Feira de Santana BA|Vitória da Conquista BA|Camaçari BA|Itabuna BA|Juazeiro BA|Lauro de Freitas BA|Ilhéus BA|Jequié BA|Teixeira de Freitas BA|Barreiras BA|Alagoinhas BA|Porto Seguro BA|Simões Filho BA|Paulo Afonso BA|Fortaleza CE|Caucaia CE|Juazeiro do Norte CE|Maracanaú CE|Sobral CE|Brasília DF|Vitória ES|Vila Velha ES|Serra ES|Cariacica ES|Cachoeiro de Itapemirim ES|Linhares ES|Goiânia GO|Aparecida de Goiânia GO|Anápolis GO|Rio Verde GO|São Luís MA|Imperatriz MA|Belo Horizonte MG|Uberlândia MG|Contagem MG|Juiz de Fora MG|Betim MG|Montes Claros MG|Ribeirão das Neves MG|Uberaba MG|Governador Valadares MG|Ipatinga MG|Sete Lagoas MG|Divinópolis MG|Poços de Caldas MG|Patos de Minas MG|Pouso Alegre MG|Varginha MG|Campo Grande MS|Dourados MS|Cuiabá MT|Várzea Grande MT|Rondonópolis MT|Sinop MT|Belém PA|Ananindeua PA|Santarém PA|Marabá PA|João Pessoa PB|Campina Grande PB|Recife PE|Jaboatão dos Guararapes PE|Olinda PE|Caruaru PE|Petrolina PE|Paulista PE|Teresina PI|Parnaíba PI|Curitiba PR|Londrina PR|Maringá PR|Ponta Grossa PR|Cascavel PR|São José dos Pinhais PR|Foz do Iguaçu PR|Colombo PR|Guarapuava PR|Rio de Janeiro RJ|São Gonçalo RJ|Duque de Caxias RJ|Nova Iguaçu RJ|Niterói RJ|Belford Roxo RJ|Campos dos Goytacazes RJ|São João de Meriti RJ|Petrópolis RJ|Volta Redonda RJ|Macaé RJ|Cabo Frio RJ|Natal RN|Mossoró RN|Parnamirim RN|Porto Velho RO|Ji-Paraná RO|Boa Vista RR|Porto Alegre RS|Caxias do Sul RS|Canoas RS|Pelotas RS|Santa Maria RS|Gravataí RS|Novo Hamburgo RS|Passo Fundo RS|São Leopoldo RS|Florianópolis SC|Joinville SC|Blumenau SC|São José SC|Itajaí SC|Chapecó SC|Criciúma SC|Balneário Camboriú SC|Palhoça SC|Lages SC|Jaraguá do Sul SC|Aracaju SE|Nossa Senhora do Socorro SE|São Paulo SP|Guarulhos SP|Campinas SP|São Bernardo do Campo SP|Santo André SP|Osasco SP|São José dos Campos SP|Ribeirão Preto SP|Sorocaba SP|Mauá SP|São José do Rio Preto SP|Mogi das Cruzes SP|Santos SP|Diadema SP|Jundiaí SP|Piracicaba SP|Carapicuíba SP|Bauru SP|Itaquaquecetuba SP|São Vicente SP|Franca SP|Praia Grande SP|Guarujá SP|Taubaté SP|Limeira SP|Suzano SP|Taboão da Serra SP|Sumaré SP|Barueri SP|Embu das Artes SP|São Carlos SP|Indaiatuba SP|Cotia SP|Americana SP|Marília SP|Araraquara SP|Presidente Prudente SP|Jacareí SP|Hortolândia SP|Santana de Parnaíba SP|Rio Claro SP|Araçatuba SP|Atibaia SP|Bragança Paulista SP|Valinhos SP|Palmas TO|Araguaína TO`.split('|').map((s) => { const i = s.lastIndexOf(' '); return { name: s.slice(0, i), uf: s.slice(i + 1) }; });

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const withNorm = (list) => list.map((c) => ({ ...c, n: norm(c.name) }));

const FILE = () => resolve(DATA_DIR, 'municipios.json');
let all = null;
let loading = null;
let builtin = withNorm(BUILTIN);

function fromDisk() {
  if (isMemory || !existsSync(FILE())) return null;
  try { const l = JSON.parse(readFileSync(FILE(), 'utf8')); return Array.isArray(l) && l.length > 5000 ? withNorm(l) : null; } catch { return null; }
}

async function fromIbge() {
  const res = await fetch('https://servicodados.ibge.gov.br/api/v1/localidades/municipios?view=nivelado', { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`IBGE ${res.status}`);
  const rows = await res.json();
  const list = rows.map((r) => ({ name: r['municipio-nome'], uf: r['UF-sigla'] })).filter((c) => c.name && c.uf);
  if (list.length < 5000) throw new Error('lista do IBGE incompleta');
  if (!isMemory) writeFileSync(FILE(), JSON.stringify(list));
  return withNorm(list);
}

function ensure() {
  if (all) return;
  all = fromDisk();
  if (all || loading) return;
  loading = fromIbge().then((l) => { all = l; }).catch((e) => { console.warn(`[cidades] sem a lista do IBGE agora (${e.message}); usando a lista embutida`); }).finally(() => { loading = null; });
}

// Peso das cidades grandes para aparecerem primeiro quando o começo do nome empata.
const BIG = new Set(BUILTIN.map((c) => `${norm(c.name)}|${c.uf}`));

/** Até `limit` cidades que combinam com o texto ("camp", "campinas sp", "são j"). */
export async function suggestCities(q, { uf = null, limit = 8 } = {}) {
  ensure();
  if (!all && loading) await Promise.race([loading, new Promise((r) => setTimeout(r, 2500))]);
  const list = all || builtin;
  let t = norm(String(q || '').replace(/,/g, ' '));
  let wantUf = uf ? String(uf).toUpperCase() : null;
  const m = t.match(/^(.*?)\s([a-z]{2})$/);
  if (m && /^(ac|al|am|ap|ba|ce|df|es|go|ma|mg|ms|mt|pa|pb|pe|pi|pr|rj|rn|ro|rr|rs|sc|se|sp|to)$/.test(m[2]) && m[1]) { t = m[1]; wantUf = m[2].toUpperCase(); }
  if (!t) return [];
  const scored = [];
  for (const c of list) {
    if (wantUf && c.uf !== wantUf) continue;
    let s = -1;
    if (c.n === t) s = 0;
    else if (c.n.startsWith(t)) s = 1;
    else if (c.n.split(' ').some((w) => w.startsWith(t))) s = 2;
    else if (t.length >= 4 && c.n.includes(t)) s = 3;
    if (s < 0) continue;
    scored.push({ c, s: s * 2 - (BIG.has(`${c.n}|${c.uf}`) ? 1 : 0) });
  }
  scored.sort((a, b) => a.s - b.s || a.c.name.length - b.c.name.length || a.c.name.localeCompare(b.c.name, 'pt-BR'));
  return scored.slice(0, limit).map(({ c }) => ({ name: c.name, uf: c.uf, label: `${c.name}, ${c.uf}` }));
}

export function warmCities() { ensure(); }
