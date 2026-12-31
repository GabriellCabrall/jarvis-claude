// Janela transparente da esfera + icone na bandeja + leitor de audio.
const { app, BrowserWindow, Tray, Menu, nativeImage, screen, ipcMain, dialog } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const MAC = process.platform === 'darwin';
const READER = path.join(__dirname, 'audio', MAC ? 'JarvisMac' : 'ClaudeAudio.exe'); // leitor de audio nativo
const KEY = MAC ? 'Command' : 'Ctrl'; // no Mac, Ctrl + clique ja e o botao direito
const args = process.argv.slice(1);
const SIZE = 460;            // tamanho da janela, em pixels
const HIDE_AFTER_MS = Number((args.find((a) => a.startsWith('--hide-after=')) || '').split('=')[1]) || 12000; // some depois deste tempo de silencio
const VOICE_LEVEL = 0.0015;  // volume minimo que conta como voz
const shotArg = args.find((a) => a.startsWith('--shot=')); // teste: salva capturas da propria janela
const testMs = Number((args.find((a) => a.startsWith('--quit-after=')) || '').split('=')[1]) || 0;

let win, tray, audio, quitting = false, retryTimer = null;
let demo = args.includes('--demo');
const testing = args.some((a) => a.startsWith('--test-')); // nos testes, o mouse de verdade e ignorado
const mute = args.includes('--mudo'); // demonstracao so visual, com sinal inventado
let demoAudio = null, warning = null;
let system = args.includes('--system'); // som do PC inteiro (plano B)
const posFile = (args.find((a) => a.startsWith('--pos-file=')) || '').slice(11) || path.join(__dirname, 'posicao.json');
const modeFile = path.join(__dirname, 'modo.json');
const COLORS = { azul: 'Azul', verde: 'Verde', amarelo: 'Amarelo', vermelho: 'Vermelho' }; // as cores em si ficam em cores.js
const saved = loadPrefs();
let mode = (args.find((a) => a.startsWith('--mode=')) || '').slice(7) || (saved.modo === 'rosto' ? 'rosto' : 'esfera');
const testColor = (args.find((a) => a.startsWith('--cor=')) || '').slice(6); // teste: usa a cor sem salvar
const validColor = (c) => (Object.hasOwn(COLORS, c) ? c : 'azul');
const colors = { esfera: validColor(testColor || saved.corEsfera), rosto: validColor(testColor || saved.corRosto) };
function loadPrefs() {
  try { return JSON.parse(fs.readFileSync(modeFile, 'utf8')) || {}; } catch { return {}; }
}
function savePrefs() {
  try { fs.writeFileSync(modeFile, JSON.stringify({ modo: mode, corEsfera: colors.esfera, corRosto: colors.rosto })); }
  catch (e) { log('nao consegui salvar as preferencias:', e.message); }
}
function setColor(which, c) {
  colors[which] = c;
  win.webContents.send('colors', colors);
  log('cor:', which, c);
  savePrefs();
  peek();
}
function setMode(v) {
  mode = v;
  win.webContents.send('mode', v);
  savePrefs();
  peek();
}
function peek() {
  lastVoice = Math.max(lastVoice, Date.now() - HIDE_AFTER_MS + 6000); // mostra por uns segundos o que foi escolhido
  update();
  refreshMenu();
}
let closing = null;
let ctrlReady = false;                  // Ctrl segurado com o mouse em cima
let mouse = { ctrl: false, down: false, since: 0 };
let moving = false, drag = null, dragTimer = null;
let cursor = () => screen.getCursorScreenPoint();
let pinned = args.includes('--visivel'), shown = false, lastVoice = 0, frames = 0, peak = 0;

if (!app.requestSingleInstanceLock() || args.includes('--fechar')) app.quit();
else app.whenReady().then(start);
app.on('second-instance', (_e, argv) => {
  if (argv.includes('--fechar')) { app.quit(); return; }
  if (closing) { clearTimeout(closing); closing = null; log('chamada nova: cancelei o fechamento'); }
  if (argv.includes('--demo')) { startDemo(); return; }
  if (argv.includes('--auto')) { log('ja estava aberto'); return; } // abertura automatica: nao fixa na tela
  pinned = true; log('aberto de novo pelo atalho: manter visivel'); update(); refreshMenu(); });
app.on('window-all-closed', () => {});
app.on('before-quit', () => { quitting = true; stopAudio(); if (demoAudio) demoAudio.kill(); });

const logFile = path.join(__dirname, args.some((a) => a.startsWith('--pos-file=')) ? 'teste.log' : 'jarvis.log');
function log(...a) { // registro curto do que o programa fez, sem nada de audio; recomeca a cada abertura
  const line = [new Date().toTimeString().slice(0, 8), ...a].join(' ');
  console.log(line);
  fs.appendFile(logFile, line + '\n', () => {});
}

function start() {
  try { fs.writeFileSync(logFile, ''); } catch {} // so quem ficou com a janela zera o registro
  if (MAC) app.dock.hide(); // so o anel na barra de menus, sem icone no Dock
  win = new BrowserWindow({
    width: SIZE, height: SIZE, show: false, frame: false, transparent: true, backgroundColor: '#00000000',
    resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, focusable: false, hasShadow: false, alwaysOnTop: true, title: 'Jarvis',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, sandbox: true, backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  if (MAC) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); // aparece em todas as mesas e sobre a tela cheia
  win.setIgnoreMouseEvents(true); // os cliques passam
  win.webContents.on('console-message', (e) => log('[tela]', e.message));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile('index.html');
  place();
  for (const ev of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(ev, place);

  tray = new Tray(trayIcon());
  tray.setToolTip(MAC ? 'Jarvis' : 'Jarvis: clique para mover');
  if (!MAC) tray.on('click', () => setMoving(!moving)); // no Mac, o clique abre o menu
  refreshMenu();

  setInterval(checkCtrl, 50);
  if (args.includes('--test-move')) testMove();
  if (args.includes('--test-mode')) [[3500, 'rosto'], [8500, 'esfera']].forEach(([ms, v]) => setTimeout(() => { log('modo', v); setMode(v); }, ms));
  if (args.includes('--test-color')) [[2000, 'esfera', 'verde'], [2100, 'rosto', 'vermelho'], [4000, 'esfera', 'amarelo']].forEach(([ms, w, c]) => setTimeout(() => setColor(w, c), ms));
  ipcMain.once('ready', () => {
    log('esfera pronta');
    startAudio();
    if (demo && !mute) startDemo();
    setInterval(update, 200);
    update();
  });
  if (shotArg) setInterval(shot, Number((args.find((a) => a.startsWith('--shot-every=')) || '').split('=')[1]) || 1500);
  if (testMs) setTimeout(() => { log('fim do teste: quadros', frames, 'pico', peak); app.quit(); }, testMs);
}

function savedPos() {
  try {
    const p = JSON.parse(fs.readFileSync(posFile, 'utf8'));
    if (Number.isFinite(p.x) && Number.isFinite(p.y)) return p;
  } catch {} // sem posicao salva: usa o canto
  return null;
}
function moveTo(x, y) { // mantem a esfera dentro do monitor mais proximo
  const a = screen.getDisplayNearestPoint({ x: Math.round(x + SIZE / 2), y: Math.round(y + SIZE / 2) }).workArea;
  const over = 40; // a janela tem uma margem vazia em volta da esfera
  const fit = (v, start, len) => Math.round(Math.max(start - over, Math.min(start + len - SIZE + over, v)));
  win.setBounds({ x: fit(x, a.x, a.width), y: fit(y, a.y, a.height), width: SIZE, height: SIZE });
}
function place() {
  if (drag) return;
  const a = screen.getPrimaryDisplay().workArea;
  const p = savedPos() || { x: a.x + a.width - SIZE - 24, y: a.y + a.height - SIZE - 24 };
  moveTo(p.x, p.y);
}

// Modo de mover: so nele a esfera recebe o mouse. Ao soltar, ela fica fixa.
function setMoving(on) {
  if (drag) endDrag();
  moving = on;
  ctrlReady = false;
  win.setIgnoreMouseEvents(!on);
  win.webContents.send('moving', on);
  log(on ? 'modo de mover ligado' : 'modo de mover desligado');
  if (!on) lastVoice = Math.max(lastVoice, Date.now() - HIDE_AFTER_MS + 3000); // deixa ver onde ficou
  update();
  refreshMenu();
}
const inside = () => {
  const c = cursor(), w = win.getBounds();
  return c.x >= w.x && c.y >= w.y && c.x < w.x + w.width && c.y < w.y + w.height;
};
function onMouse(m) { // vem do leitor nativo, entao funciona sem a janela ter o foco
  const pressed = m.down && !mouse.down;
  mouse = { ctrl: m.ctrl, down: m.down, since: m.ctrl === mouse.ctrl ? mouse.since : Date.now() };
  if (pressed && (moving || ctrlReady) && inside()) startDrag();
  if (!m.down && drag) endDrag();
  checkCtrl();
}
function checkCtrl() { // segurar Ctrl em cima por um instante ja permite arrastar, sem passar pela bandeja
  if (moving || drag || !shown) return;
  const on = mouse.ctrl && Date.now() - mouse.since > 150 && inside();
  if (on === ctrlReady || (on && mouse.down)) return;
  if (!on) { setMoving(false); return; }
  ctrlReady = true;
  log(KEY, 'em cima: pronto para arrastar');
  win.setIgnoreMouseEvents(false);
  win.webContents.send('moving', true);
}
function startDrag() {
  if (!(moving || ctrlReady) || drag) return;
  log('arraste comecou');
  const c = cursor(), w = win.getBounds();
  drag = { dx: w.x - c.x, dy: w.y - c.y, x: w.x, y: w.y };
  dragTimer = setInterval(() => { const p = cursor(); moveTo(p.x + drag.dx, p.y + drag.dy); }, 16);
}
function endDrag() {
  if (!drag) return;
  clearInterval(dragTimer);
  const p = cursor();
  moveTo(p.x + drag.dx, p.y + drag.dy);
  const w = win.getBounds(), moved = Math.hypot(w.x - drag.x, w.y - drag.y) > 4;
  drag = null;
  if (!moved && moving) return; // clique sem arrastar: continua no modo de mover
  if (moved) try { fs.writeFileSync(posFile, JSON.stringify({ x: w.x, y: w.y })); log('posicao salva', w.x, w.y); }
  catch (e) { log('nao consegui salvar a posicao:', e.message); }
  setMoving(false);
}
function resetPos() {
  log('voltar para o canto');
  try { fs.unlinkSync(posFile); } catch {}
  setMoving(false);
  place();
}

function update() {
  if (!win || win.isDestroyed()) return;
  const want = demo || pinned || moving || ctrlReady || drag || Date.now() - lastVoice < HIDE_AFTER_MS;
  if (want === shown) return;
  shown = want;
  log(want ? 'aparecendo' : 'sumindo');
  if (want) {
    win.showInactive(); // mostra sem roubar o foco
    win.setAlwaysOnTop(true, 'screen-saver');
    win.webContents.send('visible', true);
  } else {
    win.webContents.send('visible', false);
    setTimeout(() => { if (!shown && !win.isDestroyed()) win.hide(); }, 1200); // espera a animacao de saida
  }
}

function startAudio() {
  if (!fs.existsSync(READER)) { log('falta', path.basename(READER), 'na pasta audio: rode "npm run build-audio"'); return; }
  const child = spawn(READER, ['watch', '--mouse', ...(system ? ['--system'] : []), ...args.filter((a) => a.startsWith('--name='))], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  audio = child;
  let buf = '';
  child.stdin.on('error', () => {});
  child.stdout.on('data', (d) => {
    buf += d;
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines) {
      let m;
      try { m = JSON.parse(line); } catch { continue; }
      if (m.ctrl !== undefined) { if (!testing) onMouse(m); continue; }
      if (m.rms === undefined) {
        log('[audio]', line);
        if (m.ended && m.left === 0) callEnded();
        continue;
      }
      frames++;
      peak = Math.max(peak, m.rms);
      if (m.rms > VOICE_LEVEL) lastVoice = Date.now();
      if (!demo && shown) win.webContents.send('audio', m);
    }
  });
  child.on('error', (e) => log('leitor de audio:', e.message));
  child.on('exit', (code) => {
    if (audio !== child) return; // troca de modo: ja ha outro no lugar
    audio = null;
    if (quitting) return;
    log('leitor de audio parou, codigo', code, '- tentando de novo');
    retryTimer = setTimeout(startAudio, 3000);
  });
}
// A ultima chamada terminou: a esfera some e o Jarvis fecha.
function callEnded() {
  if (demo || moving) { log('chamada acabou, mas esta em demonstracao ou sendo movido: continua aberto'); return; }
  log('chamada acabou: fechando');
  pinned = false;
  lastVoice = 0;
  update();
  clearTimeout(closing);
  closing = setTimeout(() => app.quit(), 1300);
}
function stopAudio() {
  clearTimeout(retryTimer);
  const child = audio;
  audio = null;
  if (child) child.kill();
}

// Demonstracao: a voz do Windows fala uma frase, e a boca segue esse som de verdade
const DEMO_TEXT = 'Oi! Esta é uma demonstração. É assim que eu me mexo quando estou falando com você. Ficou bom?';
function startDemo() {
  if (demoAudio) return;
  demo = true;
  update();
  refreshMenu();
  // no Mac, a voz pode sair de um processo do sistema, entao a demonstracao ouve o som todo
  demoAudio = spawn(READER, ['watch', MAC ? '--system' : '--name=' + path.basename(process.execPath, '.exe')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  const child = demoAudio;
  child.on('error', (e) => { log('demonstracao:', e.message); endDemo(); });
  child.stdin.on('error', () => {});
  let buf = '', top = 0, count = 0;
  child.stdout.on('data', (d) => {
    buf += d;
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const l of lines) try {
      const m = JSON.parse(l);
      if (m.rms === undefined || child !== demoAudio) continue;
      top = Math.max(top, m.rms); count++;
      win.webContents.send('audio', m);
    } catch {}
  });
  const vol = Number((args.find((a) => a.startsWith('--volume=')) || '').split('=')[1]) || 1;
  // o "true" conta como clique do usuario, exigido para a pagina poder falar
  win.webContents.executeJavaScript(`speakDemo(${JSON.stringify(DEMO_TEXT)}, ${vol})`, true)
    .then((r) => { log('demonstracao:', r, '| quadros', count, '| pico', top); if (MAC && !top && child === demoAudio) warning = warnPermission(); }, (e) => log('demonstracao falhou:', e.message))
    .finally(() => { if (child === demoAudio) endDemo(); });
}
function warnPermission() { // sem a permissao, o macOS nao da erro: entrega so silencio
  return dialog.showMessageBox({
    type: 'warning', message: 'O Jarvis não conseguiu ouvir o som do Mac',
    detail: 'Se o Mac não estava no mudo, falta a permissão. Abra Ajustes do Sistema > Privacidade e Segurança > Gravação de Tela e do Áudio do Sistema, ligue o Electron na parte de áudio e abra o Jarvis de novo. Se você acabou de permitir, é só repetir a demonstração.',
  });
}
function endDemo() {
  const child = demoAudio;
  demoAudio = null;
  demo = false;
  if (child) child.kill();
  if (win.isDestroyed()) return;
  win.webContents.executeJavaScript('speechSynthesis.cancel()').catch(() => {});
  lastVoice = Math.max(lastVoice, Date.now() - HIDE_AFTER_MS + 2000);
  update();
  refreshMenu();
  if (args.includes('--demo')) Promise.resolve(warning).then(() => setTimeout(() => app.quit(), 3500)); // "npm run demo" termina sozinho
}

const colorMenu = (which) => Object.entries(COLORS).map(([c, label]) => (
  { label, type: 'radio', checked: colors[which] === c, click: () => setColor(which, c) }));
function refreshMenu() {
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Esfera do Jarvis', type: 'radio', checked: mode === 'esfera', click: () => setMode('esfera') },
    { label: 'Rosto do Claude', type: 'radio', checked: mode === 'rosto', click: () => setMode('rosto') },
    { type: 'separator' },
    { label: 'Cor da esfera', submenu: colorMenu('esfera') },
    { label: 'Cor do rosto', submenu: colorMenu('rosto') },
    { type: 'separator' },
    { label: 'Mover na tela', type: 'checkbox', checked: moving, click: () => setMoving(!moving) },
    { label: 'Voltar para o canto', click: resetPos },
    { type: 'separator' },
    { label: 'Manter visível durante a chamada', type: 'checkbox', checked: pinned, click: (i) => { pinned = i.checked; log('manter visivel:', pinned); update(); } },
    { label: 'Demonstração com voz', type: 'checkbox', checked: demo, click: () => (demo ? endDemo() : startDemo()) },
    { label: `Reagir a todo o som do ${MAC ? 'Mac' : 'PC'}`, type: 'checkbox', checked: system, click: (i) => { system = i.checked; stopAudio(); startAudio(); } },
    { type: 'separator' },
    { label: 'Fechar o Jarvis', click: () => app.quit() },
  ]));
}

ipcMain.handle('config', () => ({ demo: demo && mute, mode, colors }));

function trayIcon() { // anel azul desenhado na hora, para nao depender de arquivo
  const n = 32, b = Buffer.alloc(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = Math.hypot(x - 15.5, y - 15.5);
    const a = Math.min(1, Math.max(0, 2.6 - Math.abs(r - 12.5)) + Math.max(0, Math.min(1, 6.5 - r)));
    const i = (y * n + x) * 4; // BGRA com alfa pre-multiplicado
    b[i] = 255 * a; b[i + 1] = 190 * a; b[i + 2] = 50 * a; b[i + 3] = 255 * a;
  }
  return nativeImage.createFromBitmap(b, { width: n, height: n, scaleFactor: MAC ? 2 : 1 }); // no Mac: 16 pontos, nitido em tela Retina
}

let shotN = 0;
async function shot() {
  if (!shown) return;
  const img = await win.webContents.capturePage();
  const f = `${shotArg.slice(7)}-${++shotN}.png`;
  fs.writeFileSync(f, img.toPNG());
  log('captura', f);
}

// Teste do movimento, com cursor e botoes simulados, sem mexer no mouse do usuario
function testMove() {
  const at = (ms, f) => setTimeout(f, ms), b = () => win.getBounds();
  let c = { x: 0, y: 0 };
  const over = () => { c = { x: b().x + 230, y: b().y + 230 }; };
  const btn = (ctrl, down) => onMouse({ ctrl, down });
  const pull = (t, ctrl, dx, dy, name) => {
    at(t, () => { over(); btn(ctrl, false); });
    at(t + 300, () => btn(ctrl, true));
    at(t + 450, () => { c = { x: c.x + dx, y: c.y + dy }; });
    at(t + 600, () => btn(ctrl, false));
    at(t + 700, () => { btn(false, false); log('>>', name, JSON.stringify(b()), 'movendo', moving, 'ctrl', ctrlReady); });
  };
  at(1200, () => { cursor = () => c; lastVoice = Date.now(); update(); log('>> inicio', JSON.stringify(b())); });
  pull(1500, false, -100, -50, 'sem Ctrl nem anel (nao pode mover)');
  pull(2300, true, -100, -50, 'com Ctrl');
  at(3100, () => setMoving(true));
  pull(3200, false, 0, 0, 'anel, clique parado (continua no modo)');
  pull(4000, false, -100, -50, 'pelo anel');
  at(4800, () => { setMode('esfera'); setMode('rosto'); resetPos(); });
  pull(5000, true, -300, -100, 'com Ctrl depois de voltar para o canto e trocar o modo');
  at(5800, () => { lastVoice = 0; update(); });
  at(7200, () => { log('>> escondido, visivel:', win.isVisible()); lastVoice = Date.now(); update(); });
  pull(7400, true, 50, 50, 'com Ctrl depois de sumir e voltar');
  pull(8200, true, -9000, -9000, 'jogado para fora');
}
