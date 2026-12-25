// Ponto de partida do servidor. Se os dados ficam na nuvem (SUPABASE_URL + SUPABASE_SERVICE_KEY)
// e esta máquina está vazia (ex.: Render grátis depois de reiniciar), baixa a última cópia
// ANTES de abrir os bancos. Depois sobe o sistema normalmente.
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { restoreFromCloud, cloudEnabled } from './cloud.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.env.SYNCH_DB && process.env.SYNCH_DB !== ':memory:'
  ? dirname(process.env.SYNCH_DB)
  : resolve(process.env.SYNCH_DATA || resolve(root, 'data'));

if (cloudEnabled()) {
  try {
    const r = await restoreFromCloud(dataDir);
    console.log(r.restored ? `[nuvem] dados restaurados (${r.files} arquivos, salvos em ${r.savedAt}).` : `[nuvem] ligada; restauração não necessária: ${r.reason}.`);
  } catch (e) {
    // Sem conseguir ler a nuvem, NÃO sobe vazio: subir vazio criaria logins novos e a próxima
    // cópia apagaria os dados bons na nuvem.
    console.error('[nuvem] não consegui baixar os dados:', e.message);
    console.error('[nuvem] confira SUPABASE_URL e SUPABASE_SERVICE_KEY. O sistema não vai subir vazio para não sobrescrever a cópia boa.');
    process.exit(1);
  }
}

// Recuperação de emergência da senha do admin (ver recover-admin.js). Se falhar, o sistema sobe igual.
try {
  const { recoverAdmin } = await import('./recover-admin.js');
  console.log(`[admin] recuperação de senha: ${recoverAdmin()}.`);
} catch (e) { console.error('[admin] recuperação de senha falhou:', e.message); }

await import('./index.js');
