// Abre o Jarvis: node scripts/abrir.mjs [opções]
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
let r;
if (process.platform === 'darwin') {
  // pelo "open", a permissão de gravar o som fica com o Electron, e não com o Terminal
  r = spawnSync('open', ['-n', '-a', path.join(root, 'node_modules/electron/dist/Electron.app'), '--args', root, ...args], { stdio: 'inherit' });
} else {
  r = spawnSync(createRequire(import.meta.url)('electron'), [root, ...args], { stdio: 'inherit' });
}
if (r.error) console.error(r.error.message);
process.exit(r.status ?? 1);
