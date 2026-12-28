// Liga ou desliga o vigia no Claude Code: node scripts/vigia.mjs ligar | desligar
// Mexe só no gancho SessionStart do settings.json e guarda uma cópia antes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const action = process.argv[2];
if (!['ligar', 'desligar'].includes(action)) { console.error('Use: node scripts/vigia.mjs ligar | desligar'); process.exit(1); }
const program = process.platform === 'darwin' ? 'JarvisMac' : 'JarvisVigia.exe';
const exe = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'audio', program);
const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const file = path.join(dir, 'settings.json');

if (action === 'ligar' && !fs.existsSync(exe)) { console.error(`Falta o ${program}. Rode antes: npm run setup`); process.exit(1); }
let cfg = {};
if (fs.existsSync(file)) {
  try { cfg = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
  catch { console.error(`Não consegui ler ${file}. Nada foi alterado.`); process.exit(1); }
  fs.copyFileSync(file, `${file}.antes-do-jarvis`);
}
// tira a versão antiga, sem mexer nos outros ganchos
const groups = (cfg.hooks?.SessionStart ?? [])
  .map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !String(h.command).includes(program)) }))
  .filter((g) => g.hooks.length);
if (action === 'ligar') groups.push({ hooks: [{ type: 'command', command: `"${path.resolve(exe).replaceAll('\\', '/')}" start`, timeout: 10 }] });
cfg.hooks = { ...cfg.hooks, SessionStart: groups };
if (!groups.length) delete cfg.hooks.SessionStart;
if (!Object.keys(cfg.hooks).length) delete cfg.hooks;
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n');
console.log(action === 'ligar'
  ? 'Vigia ligado. Abra uma sessão nova do Claude Code e use /voice call.'
  : 'Vigia desligado. Ele deixa de iniciar nas próximas sessões do Claude Code.');
