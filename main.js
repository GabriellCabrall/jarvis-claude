// Janela transparente da esfera + icone na bandeja + leitor de audio.
const { app, BrowserWindow, Tray, Menu, nativeImage, screen, ipcMain } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const args = process.argv.slice(1);
const SIZE = 460;            // tamanho da janela, em pixels
const HIDE_AFTER_MS = Number((args.find((a) => a.startsWith('--hide-after=')) || '').split('=')[1]) || 12000; // some depois deste tempo de silencio
const VOICE_LEVEL = 0.0015;  // volume minimo que conta como voz
const shotArg = args.find((a) => a.startsWith('--shot=')); // teste: salva capturas da propria janela
const testMs = Number((args.find((a) => a.startsWith('--quit-after=')) || '').split('=')[1]) || 0;

let win, tray, audio, quitting = false, retryTimer = null;
let demo = args.includes('--demo');
let system = args.includes('--system'); // som do PC inteiro (plano B)
const posFile = (args.find((a) => a.startsWith('--pos-file=')) || '').slice(11) || path.join(__dirname, 'posicao.json');
const modeFile = path.join(__dirname, 'modo.json');
let mode = (args.find((a) => a.startsWith('--mode=')) || '').slice(7) || loadMode(); // 'esfera' ou 'rosto'
function loadMode() {
  try { return JSON.parse(fs.readFileSync(modeFile, 'utf8')).modo === 'rosto' ? 'rosto' : 'esfera'; } catch { return 'esfera'; }
}
function setMode(v) {
  mode = v;
  win.webContents.send('mode', v);
  try { fs.writeFileSync(modeFile, JSON.stringify({ modo: v })); } catch (e) { log('nao consegui salvar o modo:', e.message); }
  lastVoice = Math.max(lastVoice, Date.now() - HIDE_AFTER_MS + 6000); // mostra por uns segundos o que foi escolhido
  update();
  refreshMenu();
}
let closing = null;
let ctrlReady = false, ctrlTimer = null; // Ctrl segurado com o mouse em cima
let moving = false, drag = null, dragTimer = null;
let cursor = () => screen.getCursorScreenPoint();
let pinned = false, shown = false, lastVoice = 0, frames = 0, peak = 0;

if (!app.requestSingleInstanceLock() || args.includes('--fechar')) app.quit();
else app.whenReady().then(start);
app.on('second-instance', (_e, argv) => {
  if (argv.includes('--fechar')) { app.quit(); return; }
  if (closing) { clearTimeout(closing); closing = null; log('chamada nova: cancelei o fechamento'); }
  if (argv.includes('--auto')) { log('ja estava aberto'); return; } // abertura automatica: nao fixa na tela
  pinned = true; update(); refreshMenu(); });
app.on('window-all-closed', () => {});
app.on('before-quit', () => { quitting = true; stopAudio(); });

const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);

function start() {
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
  win.setIgnoreMouseEvents(true, { forward: true }); // so avisa onde o mouse esta; os cliques passam
  win.webContents.on('console-message', (e) => log('[tela]', e.message));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile('index.html');
  place();
  for (const ev of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(ev, place);

  tray = new Tray(trayIcon());
  tray.setToolTip('Jarvis: clique para mover');
  tray.on('click', () => setMoving(!moving));
  refreshMenu();

  ipcMain.on('ctrl-hover', (_e, on) => ctrlHover(on === true));
  ipcMain.on('drag-start', startDrag);
  ipcMain.on('drag-end', endDrag);
  if (args.includes('--test-move')) testMove();
  if (args.includes('--test-ctrl')) testCtrl();
  if (args.includes('--test-mode')) [[3500, 'rosto'], [8500, 'esfera']].forEach(([ms, v]) => setTimeout(() => { log('modo', v); setMode(v); }, ms));
  ipcMain.once('ready', () => {
    log('esfera pronta');
    startAudio();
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
  clearInterval(ctrlTimer);
  ctrlReady = false;
  win.setIgnoreMouseEvents(!on, { forward: true });
  win.webContents.send('moving', on);
  log(on ? 'modo de mover ligado' : 'modo de mover desligado');
  if (!on) lastVoice = Math.max(lastVoice, Date.now() - HIDE_AFTER_MS + 3000); // deixa ver onde ficou
  update();
  refreshMenu();
}
function ctrlHover(on) { // com Ctrl, a esfera aceita o arraste sem passar pela bandeja
  if (moving || drag || on === ctrlReady) return;
  if (!on) return setMoving(false);
  ctrlReady = true;
  win.setIgnoreMouseEvents(false);
  ctrlTimer = setInterval(() => { // seguranca: solta os cliques se o mouse sair de cima
    const c = cursor(), w = win.getBounds();
    if (!drag && (c.x < w.x || c.y < w.y || c.x >= w.x + w.width || c.y >= w.y + w.height)) setMoving(false);
  }, 150);
}
function startDrag() {
  if (!(moving || ctrlReady) || drag) return;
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
  try { fs.unlinkSync(posFile); } catch {}
  setMoving(false);
  place();
}

function update() {
  if (!win || win.isDestroyed()) return;
  const want = demo || pinned || moving || Date.now() - lastVoice < HIDE_AFTER_MS;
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
  const exe = path.join(__dirname, 'audio', 'ClaudeAudio.exe');
  if (!fs.existsSync(exe)) { log('falta audio/ClaudeAudio.exe: rode "npm run build-audio"'); return; }
  const child = spawn(exe, ['watch', ...(system ? ['--system'] : []), ...args.filter((a) => a.startsWith('--name='))], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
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
  if (pinned || demo || moving) { log('chamada acabou, mas a esfera esta em uso: continua aberto'); return; }
  log('chamada acabou: fechando');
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

function refreshMenu() {
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Esfera do Jarvis', type: 'radio', checked: mode === 'esfera', click: () => setMode('esfera') },
    { label: 'Rosto do Claude', type: 'radio', checked: mode === 'rosto', click: () => setMode('rosto') },
    { type: 'separator' },
    { label: 'Mover na tela', type: 'checkbox', checked: moving, click: () => setMoving(!moving) },
    { label: 'Voltar para o canto', click: resetPos },
    { type: 'separator' },
    { label: 'Manter sempre visível', type: 'checkbox', checked: pinned, click: (i) => { pinned = i.checked; update(); } },
    { label: 'Demonstração (voz simulada)', type: 'checkbox', checked: demo, click: (i) => { demo = i.checked; win.webContents.send('demo', demo); update(); } },
    { label: 'Reagir a todo o som do PC', type: 'checkbox', checked: system, click: (i) => { system = i.checked; stopAudio(); startAudio(); } },
    { type: 'separator' },
    { label: 'Fechar o Jarvis', click: () => app.quit() },
  ]));
}

ipcMain.handle('config', () => ({ demo, mode }));

function trayIcon() { // anel azul desenhado na hora, para nao depender de arquivo
  const n = 32, b = Buffer.alloc(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = Math.hypot(x - 15.5, y - 15.5);
    const a = Math.min(1, Math.max(0, 2.6 - Math.abs(r - 12.5)) + Math.max(0, Math.min(1, 6.5 - r)));
    const i = (y * n + x) * 4; // BGRA com alfa pre-multiplicado
    b[i] = 255 * a; b[i + 1] = 190 * a; b[i + 2] = 50 * a; b[i + 3] = 255 * a;
  }
  return nativeImage.createFromBitmap(b, { width: n, height: n });
}

let shotN = 0;
async function shot() {
  if (!shown) return;
  const img = await win.webContents.capturePage();
  const f = `${shotArg.slice(7)}-${++shotN}.png`;
  fs.writeFileSync(f, img.toPNG());
  log('captura', f);
}

// Teste: Ctrl + arrastar, tambem com cursor simulado
function testCtrl() {
  const at = (ms, f) => setTimeout(f, ms);
  const b = () => win.getBounds();
  let c = null;
  const ev = (type, ctrl) => win.webContents.sendInputEvent({ type, x: 230, y: 230, button: type === 'mouseMove' ? undefined : 'left', clickCount: 1, modifiers: ctrl ? ['control'] : [] });
  at(1200, () => { c = { x: b().x + 230, y: b().y + 230 }; cursor = () => c; lastVoice = Date.now(); update(); });
  at(2200, () => { ev('mouseMove', false); });
  at(2500, () => { log('mouse em cima sem Ctrl, pronto para arrastar:', ctrlReady); ev('mouseMove', true); });
  at(4500, () => { log('com Ctrl, pronto para arrastar:', ctrlReady); ev('mouseMove', false); });
  at(4800, () => { log('soltou o Ctrl:', ctrlReady); ev('mouseMove', true); });
  at(5100, () => { log('antes', JSON.stringify(b())); ev('mouseDown', true); });
  at(5300, () => { c = { x: c.x - 300, y: c.y - 100 }; });
  at(5600, () => ev('mouseUp', true));
  at(5900, () => { log('depois', JSON.stringify(b()), 'pronto:', ctrlReady); ev('mouseMove', true); });
  at(6200, () => { log('Ctrl de novo:', ctrlReady); c = { x: 5, y: 5 }; });
  at(6600, () => log('mouse saiu de cima:', ctrlReady));
}

// Teste: arrasta com eventos e cursor simulados, sem mexer no mouse do usuario
function testMove() {
  const at = (ms, f) => setTimeout(f, ms);
  let c = { x: 0, y: 0 };
  const ev = (type) => win.webContents.sendInputEvent({ type, x: 230, y: 230, button: 'left', clickCount: 1 });
  at(1500, () => { cursor = () => c; setMoving(true); });
  at(6000, () => { log('antes', JSON.stringify(win.getBounds())); ev('mouseDown'); });
  at(6200, () => ev('mouseUp'));
  at(6500, () => { log('clique sem arrastar, ainda movendo:', moving); ev('mouseDown'); });
  at(6700, () => { c = { x: -500, y: -200 }; });
  at(7000, () => ev('mouseUp'));
  at(7300, () => { log('depois', JSON.stringify(win.getBounds()), 'movendo:', moving); setMoving(true); ev('mouseDown'); });
  at(7600, () => { c = { x: -9000, y: -9000 }; });
  at(7900, () => ev('mouseUp'));
  at(8200, () => log('jogada para fora da tela, ficou em', JSON.stringify(win.getBounds())));
}
