import * as THREE from 'three';
import { matriz, TINT } from './cores.js';

const BANDS = 32;
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0x000000, 0);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 50);
camera.position.z = 6.4;
const root = new THREE.Group();
scene.add(root);

const U = {
  uTime: { value: 0 }, uLevel: { value: 0 }, uFade: { value: 0 },
  uBands: { value: new Float32Array(BANDS) }, uPx: { value: renderer.getPixelRatio() },
  uTint: { value: matriz('azul') },
};
const holo = (o) => new THREE.ShaderMaterial({
  uniforms: { ...U, ...(o.uniforms || {}) }, vertexShader: o.v, fragmentShader: o.f,
  transparent: true, depthWrite: false, depthTest: false, side: o.side ?? THREE.FrontSide,
  // Soma a luz tambem no alfa: o brilho aparece sobre a area de trabalho.
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
});
const NOISE = `
  uniform float uTime, uLevel, uFade, uPx; uniform float uBands[${BANDS}];
  float band(float x){ float p=clamp(x,0.,1.)*${BANDS - 1}.; int i=int(p); int j=min(i+1,${BANDS - 1}); return mix(uBands[i],uBands[j],fract(p)); }
  float wave(vec3 p){ return sin(p.x*3.1+uTime*1.3)*sin(p.y*3.7-uTime*1.1)*sin(p.z*3.3+uTime*.9)
    + .5*sin(p.x*6.3-uTime*2.1)*sin(p.y*5.9+uTime*1.7)*sin(p.z*6.7); }`;
// Saida com alfa pre-multiplicado e um pouco menor que a luz: da o ar de holograma.
const OUT = `${TINT} void emit(vec3 c, float a){ a=clamp(a,0.,1.)*uFade; gl_FragColor=vec4(tint(c)*a, a*.8); }`;

// Brilho de fundo
const glow = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), holo({
  v: `varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  f: `${NOISE}${OUT} varying vec2 vP; void main(){ float r=length(vP);
    float g=exp(-r*r*1.5)*(.22+uLevel*.6)+exp(-r*r*9.)*(.25+uLevel*.75);
    g*=smoothstep(1.95,1.2,r); emit(mix(vec3(.05,.45,1.),vec3(.7,.95,1.),exp(-r*r*7.)),g); }`,
}));
scene.add(glow);

// Nucleo: malha que se deforma com a voz, clara na borda
const shellV = `${NOISE} varying float vRim; varying float vD; varying vec3 vPos;
  void main(){ vec3 n=normalize(position); float d=wave(n)*(.03+uLevel*.22)+band(abs(n.y))*.10*uLevel;
    vec3 p=position*(1.+uLevel*.16+d); vD=d; vPos=n; vec4 mv=modelViewMatrix*vec4(p,1.);
    vRim=1.-abs(dot(normalize(normalMatrix*n),normalize(-mv.xyz))); gl_Position=projectionMatrix*mv; }`;
const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.82, 24), holo({
  v: shellV,
  f: `${NOISE}${OUT} varying float vRim; varying float vD; varying vec3 vPos;
    void main(){ float scan=.75+.25*sin(vPos.y*70.-uTime*5.);
      float a=pow(vRim,2.2)*(.75+uLevel*.5)*scan+max(vD,0.)*1.6+.05;
      emit(mix(vec3(.04,.4,1.),vec3(.55,.95,1.),clamp(vRim*vRim+uLevel*.5,0.,1.)),a); }`,
}));
root.add(core);
const wire = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(0.9, 5)), holo({
  v: shellV,
  f: `${NOISE}${OUT} varying float vRim; varying float vD; varying vec3 vPos;
    void main(){ emit(vec3(.25,.8,1.),.10+.28*vRim+uLevel*.35+max(vD,0.)); }`,
}));
root.add(wire);

// Particulas em volta da esfera
{
  const n = 2600, pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963;
    const R = 1.1 + Math.pow(Math.random(), 2.5) * 0.45;
    pos.set([Math.cos(a) * r * R, y * R, Math.sin(a) * r * R], i * 3);
    seed[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  root.add(new THREE.Points(g, holo({
    v: `${NOISE} attribute float seed; varying float vA;
      void main(){ vec3 n=normalize(position); float b=band(seed);
        vec3 p=position*(1.+wave(n*1.3)*.03+b*uLevel*.30);
        vec4 mv=modelViewMatrix*vec4(p,1.); vA=(.25+.75*smoothstep(-7.6,-5.2,mv.z))*(.4+(.04+.3*uLevel)*sin(uTime*2.+seed*40.)+b*.9);
        gl_PointSize=(1.2+seed*1.8+b*2.6)*uPx; gl_Position=projectionMatrix*mv; }`,
    f: `${NOISE}${OUT} varying float vA; void main(){ float d=length(gl_PointCoord-.5); emit(vec3(.45,.88,1.),smoothstep(.5,.1,d)*vA); }`,
  })));
}

// Aneis holograficos com tracos; o maior funciona como medidor do espectro
const rings = [];
function ring(r, w, dashes, fill, tilt, speed, gain, spectrum = 0) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r - w * 2 - 0.02, r + w * 2 + 0.26 * spectrum + 0.02, 256, 1), holo({
    side: THREE.DoubleSide,
    uniforms: { uR: { value: r }, uW: { value: w }, uN: { value: dashes }, uFill: { value: fill }, uGain: { value: gain }, uSpec: { value: spectrum } },
    v: `varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    f: `${NOISE}${OUT} uniform float uR,uW,uN,uFill,uGain,uSpec; varying vec2 vP;
      void main(){ float r=length(vP), t=atan(vP.y,vP.x)/6.2831853+.5;
        float cell=fract(t*uN), id=floor(t*uN)/uN;
        float dash=smoothstep(0.,.06,cell)*smoothstep(uFill,uFill-.06,cell);
        float h=uW+uSpec*.26*band(1.-abs(id*2.-1.))*(.25+uLevel);
        float body=smoothstep(uR-uW-.008,uR-uW,r)*smoothstep(uR+h+.008,uR+h,r);
        emit(mix(vec3(.08,.6,1.),vec3(.6,.97,1.),uLevel),body*dash*uGain*(.6+uLevel*.7)); }`,
  }));
  m.rotation.set(...tilt);
  const pivot = new THREE.Group();
  pivot.add(m);
  scene.add(pivot);
  rings.push({ m, pivot, speed, tilt });
}
ring(1.42, 0.010, 1, 1.1, [1.25, 0.25, 0], 0.25, 0.8);
ring(1.50, 0.028, 48, 0.55, [1.25, 0.25, 0], -0.35, 0.7);
ring(1.40, 0.016, 5, 0.78, [0.5, 1.05, 0], 0.55, 0.9);
ring(1.56, 0.008, 90, 0.4, [-0.9, 0.6, 0], -0.2, 0.8);
ring(1.58, 0.012, 120, 0.6, [0, 0, 0], 0.06, 0.75, 1);
ring(1.50, 0.010, 3, 0.62, [0, 0, 0], -0.4, 0.8);

// Sinal: voz real ou simulada
let mouth = 0;                       // abertura da boca, no modo rosto
let wanted = 'esfera', current = 'esfera', face = null;
jarvis.onMode(setMode);
async function setMode(v) { // o rosto so e carregado quando escolhido, e sai da memoria ao voltar para a esfera
  if (v === 'rosto' && !face) { face = (await import('./face.js')).createFace(); face.setColor(colors.rosto); }
  wanted = v;
}
function applyMode() {
  current = wanted;
  if (current === 'esfera' && face) { face.dispose(); face = null; }
}
let colors = { esfera: 'azul', rosto: 'azul' };
jarvis.onColors(setColors);
function setColors(c) {
  colors = c;
  U.uTint.value.copy(matriz(c.esfera));
  if (face) face.setColor(c.rosto);
}
let demo = false, visible = false, target = 0, level = 0, fade = 0, lastAudio = 0;
const bandsIn = new Float32Array(BANDS), bands = U.uBands.value;
jarvis.onVisible((v) => { visible = v; });
const moveBox = document.getElementById('move'); // moldura do modo de mover; o arraste em si fica no main.js
jarvis.onMoving((v) => { moveBox.className = v ? 'on' : ''; });
window.speakDemo = async (text, volume) => { // fala com a voz do sistema, de preferencia em portugues
  if (!speechSynthesis.getVoices().length) await new Promise((ok) => { speechSynthesis.onvoiceschanged = ok; setTimeout(ok, 2000); });
  const all = speechSynthesis.getVoices().filter((v) => v.localService);
  const voice = all.find((v) => /^pt-BR/i.test(v.lang) && /maria|francisca|thalita|luciana/i.test(v.name)) || all.find((v) => /^pt/i.test(v.lang)) || all[0];
  if (!voice) throw new Error('nenhuma voz instalada no computador');
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice; u.lang = voice.lang; u.volume = volume;
  return new Promise((ok, fail) => {
    u.onend = () => ok('falou com ' + voice.name);
    u.onerror = (e) => fail(new Error(e.error));
    speechSynthesis.speak(u);
  });
};
jarvis.onAudio((m) => {
  lastAudio = performance.now();
  // Escala em dB: voz baixa ja mexe e voz alta nao estoura
  const db = 20 * Math.log10(Math.max(m.rms, 1e-6));
  target = Math.min(1, Math.max(0, (db + 50) / 38));
  mouth = Math.min(1, Math.max(0, (db + 42) / 28)) ** 1.25;
  bandsIn.set(m.bands);
});
function simulate(t) { // silabas, frases e pausas
  const phrase = Math.sin(t * 0.9) > -0.55 ? 1 : 0;
  const syl = Math.pow(Math.abs(Math.sin(t * 7.3) * Math.sin(t * 3.1 + 1)), 0.7);
  target = phrase * (0.2 + 0.8 * syl);
  mouth = phrase * syl;
  for (let i = 0; i < BANDS; i++) {
    const x = i / BANDS;
    bandsIn[i] = target * Math.max(0, (1 - x * 0.7) * (0.55 + 0.45 * Math.sin(t * (5 + i * 0.37) + i * 1.7)));
  }
}

let prev = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if (now - prev < 15) return;             // no maximo ~60 quadros por segundo
  if (!visible && fade < 0.006) { prev = now; applyMode(); return; } // escondida: nao desenha nada
  const dt = Math.min(0.05, (now - prev) / 1000), t = now / 1000;
  prev = now;
  if (demo) simulate(t);
  else if (now - lastAudio > 150) { target = 0; mouth = 0; bandsIn.fill(0); }
  const k = (up, a, b) => 1 - Math.exp(-dt * (up ? a : b)); // sobe rapido, desce suave
  level += (target - level) * k(target > level, 28, 7);
  for (let i = 0; i < BANDS; i++) bands[i] += (bandsIn[i] - bands[i]) * k(bandsIn[i] > bands[i], 30, 8);
  const swap = current !== wanted; // troca de modo: apaga um, acende o outro
  fade += ((visible && !swap ? 1 : 0) - fade) * (1 - Math.exp(-dt * (swap ? 9 : 4.5)));
  if (swap && fade < 0.02) applyMode();
  if (current === 'rosto' && face) {
    face.update({ t, dt, level, bands, fade, mouth, px: renderer.domElement.height });
    renderer.render(face.scene, face.camera);
    return;
  }

  U.uTime.value = t; U.uLevel.value = level; U.uFade.value = fade;
  const s = 0.6 + 0.4 * fade;
  root.scale.setScalar(s);
  root.rotation.y += dt * (0.18 + level * 0.7);
  root.rotation.x = Math.sin(t * 0.3) * 0.2;
  for (const r of rings) {
    r.m.rotation.z += dt * r.speed * (1 + level * 2.5);
    r.pivot.scale.setScalar(s * (1 + level * 0.05));
    r.pivot.rotation.y = r.tilt[0] ? Math.sin(t * 0.25 + r.speed * 9) * 0.25 : 0;
  }
  renderer.render(scene, camera);
}
const cfg = await jarvis.config();
demo = cfg.demo;
setColors(cfg.colors);
await setMode(cfg.mode);
current = wanted;
requestAnimationFrame(frame);
jarvis.ready();
