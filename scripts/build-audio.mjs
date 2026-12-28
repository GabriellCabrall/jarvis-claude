// Monta os programas nativos da pasta audio: C# no Windows, Swift no Mac.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'audio');
const run = (cmd, args) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });
const stop = (msg) => { console.error(msg); process.exit(1); };

if (process.platform === 'win32') {
  const csc = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
  const base = ['-nologo', '-optimize+', '-platform:x64'];
  try {
    run(csc, [...base, '-out:ClaudeAudio.exe', 'ClaudeAudio.cs']);
    run(csc, [...base, '-target:winexe', '-out:JarvisVigia.exe', 'JarvisVigia.cs']);
  } catch { stop('Não consegui montar os programas da pasta audio. Veja a mensagem acima.'); }
} else if (process.platform === 'darwin') {
  const version = execFileSync('sw_vers', ['-productVersion'], { encoding: 'utf8' }).trim();
  const [major, minor = 0] = version.split('.').map(Number);
  if (major < 14 || (major === 14 && minor < 2)) stop(`O Jarvis precisa do macOS 14.2 ou mais novo. Este Mac tem o ${version}.`);
  try { execFileSync('xcode-select', ['-p'], { stdio: 'ignore' }); }
  catch { stop('Faltam as ferramentas de linha de comando da Apple. Rode "xcode-select --install", espere terminar e tente de novo.'); }
  try { run('xcrun', ['swiftc', '-O', '-swift-version', '5', '-o', 'JarvisMac', 'mac/main.swift']); }
  catch { stop('Não consegui montar o JarvisMac. Veja a mensagem acima.'); }
} else stop('O Jarvis só funciona no Windows e no Mac.');
