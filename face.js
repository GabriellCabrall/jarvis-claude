// Modo rosto: uma cabeca de robo esculpida por formula (SDF), sem modelo 3D externo.
import * as THREE from 'three';
import { matriz, TINT } from './cores.js';

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uTime, uLevel, uFade, uOpen, uWide, uLid, uBrow, uPx;
uniform vec3 uCheek; uniform vec2 uGaze; uniform vec3 uPos; uniform mat3 uRot; uniform float uBands[32];
${TINT}

float smin(float a,float b,float k){ float h=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); }
float smax(float a,float b,float k){ return -smin(-a,-b,k); }
float ell(vec3 p,vec3 r){ float a=length(p/r), b=length(p/(r*r)); return a*(a-1.)/max(b,1e-4); }
float cap(vec3 p,vec3 a,vec3 b,float ra,float rb){ vec3 q=p-a,d=b-a; float h=clamp(dot(q,d)/dot(d,d),0.,1.); return length(q-d*h)-mix(ra,rb,h); }

float rbox(vec3 p,vec3 b,float r){ vec3 q=abs(p)-b; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
float rrect(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float plate(vec3 p){ return rrect(p.xy-vec2(0,-.01),vec2(.50,.22),.21); }      // visor azul-claro
vec3 mouthP(vec3 p){ p.y+=.185+uOpen*.030; p.y-=p.x*p.x*(1.5-uOpen*.7); return p; }
vec3 mouthR(){ return vec3(.135+uWide*.020-uOpen*.012,.013+uOpen*.092,.10); }
float cavity(vec3 p){ vec3 m=mouthP(p),r=mouthR(); m.z-=.585; return smax(ell(m,r),abs(m.x)-r.x,.02); }
float shell(vec3 p){ // cabeca: retangulo deitado, com cantos bem redondos
  float d=rbox(p,vec3(.60,.32,.27),.28);
  d=mix(d,ell(p,vec3(.98,.72,.62)),.22);
  if(p.z>0.) d+=.022*smoothstep(.012,-.020,plate(p));
  return smax(d,-cavity(p),.014); }
vec3 eyeP(vec3 p){ // olho em coordenadas proprias; fechado, vira um arco sorrindo
  float s=p.x<0.?-1.:1.; vec3 e=p-vec3(s*.285+uGaze.x*.11,.065+uGaze.y*.09,.515);
  e.y+=e.x*e.x*4.2*(1.-clamp(uLid,0.,1.))-.02*(1.-clamp(uLid,0.,1.)); return e; }
vec3 eyeR(){ return vec3(.122,.016+.139*clamp(uLid,0.,1.),.072); }
float eyes(vec3 p){ return ell(eyeP(p),eyeR()); }
float brows(vec3 p){ vec3 q=vec3(abs(p.x),p.yz); q.y+=(q.x-.285)*(q.x-.285)*1.8;
  return cap(q,vec3(.225,.298+uBrow*.045,.528),vec3(.345,.298+uBrow*.040,.522),.017,.017); }
float ears(vec3 p){ vec3 e=vec3(abs(p.x)-.895,p.y,p.z); vec2 c=vec2(length(e.yz)-.150,abs(e.x)-.035);
  return min(max(c.x,c.y),0.)+length(max(c,0.))-.040; }
float ball(vec3 p){ return length(p-vec3(0,.865,0))-.072; }
float stalk(vec3 p){ return min(cap(p,vec3(0,.56,0),vec3(0,.82,0),.026,.018),ell(p-vec3(0,.585,0),vec3(.13,.05,.13))); }
float map(vec3 p){ return min(min(shell(p),min(eyes(p),brows(p))),min(ears(p),min(ball(p),stalk(p)))); }
vec3 nrm(vec3 p){ vec2 e=vec2(.0016,-.0016); return normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx)); }
float ao(vec3 p,vec3 n){ float o=0.,s=1.; for(int i=1;i<5;i++){ float h=.035*float(i); o+=(h-map(p+n*h))*s; s*=.7; } return clamp(1.-1.7*o,0.,1.); }
float band(float x){ float f=clamp(x,0.,1.)*31.; int i=int(f); return mix(uBands[i],uBands[min(i+1,31)],fract(f)); }

#define WHITE tint(vec3(.965,.985,1.))
#define SKY tint(vec3(.66,.86,1.))
#define BLUE tint(vec3(.36,.68,.98))
#define NAVY tint(vec3(.05,.11,.25))
#define GLOW tint(vec3(.55,.88,1.))

vec3 shade(vec3 p,vec3 rd){
  vec3 n=nrm(p), v=-rd;
  vec3 key=normalize(vec3(-.45,.75,.85))*uRot, rim=normalize(vec3(.9,.15,-.35))*uRot, up=vec3(0,1,0)*uRot;
  float ds=shell(p), de=eyes(p), db=brows(p), dr=ears(p), dl=ball(p), dt=stalk(p), occ=ao(p,n);
  float m=min(min(ds,min(de,db)),min(dr,min(dl,dt)));
  float dif=clamp(dot(n,key)*.5+.5,0.,1.);
  float fre=pow(1.-clamp(dot(n,v),0.,1.),3.);
  float spec=pow(max(dot(n,normalize(key+v)),0.),60.);
  vec3 alb=WHITE; float emit=0.;
  if(de<=m){ // olhos grandes, escuros e brilhantes
    vec3 e=eyeP(p); vec2 q=e.xy/eyeR().xy; float open=smoothstep(.25,.7,uLid);
    vec3 c=mix(NAVY,tint(vec3(.16,.48,.92)),smoothstep(.15,-.95,q.y)*.85*open);
    c+=tint(vec3(.35,.75,1.))*smoothstep(.5,.0,length(q-vec2(0,-.62)))*.30*open*(1.+uLevel);
    float hl=smoothstep(.36,.29,length((q-vec2(-.30,.40))*vec2(1.,1.15)))+smoothstep(.17,.11,length(q-vec2(.34,-.22)))*.85;
    return mix(c,vec3(1.),clamp(hl,0.,1.)*open)+fre*.12;
  }
  if(db<=m) alb=BLUE*.82;
  else if(dl<=m){ alb=GLOW; emit=.25+uLevel*.75; }
  else if(dr<=m){ float r=length(p.yz); alb=mix(BLUE,WHITE,smoothstep(.095,.085,r)); emit=smoothstep(.060,.045,r)*(.10+uLevel*.6); }
  else if(dt<=m) alb=BLUE;
  else if(p.z>0.){
    alb=mix(alb,SKY,smoothstep(.004,-.006,plate(p)));
    vec2 ch=(vec2(abs(p.x),p.y)-vec2(.475,-.125))/vec2(.095,.062);
    alb=mix(alb,uCheek,smoothstep(1.15,.55,length(ch))*.75);
    float cav=cavity(p);
    if(cav<.010){ vec3 mp=mouthP(p),r=mouthR(); float w=1.-smoothstep(.0,.010,cav);
      vec3 c=mix(tint(vec3(.10,.15,.33)),vec3(1.,.52,.55),smoothstep(-.10,-.30,(mp.y+r.y*.12)/r.y)*smoothstep(.08,.35,uOpen));
      alb=mix(alb,c,w); occ=mix(occ,1.,w); }
  }
  vec3 c=alb*(.42+.66*dif+.05*dot(n,up))*mix(tint(vec3(.62,.76,.95)),vec3(1.),occ);
  c+=spec*.30*occ+tint(vec3(.45,.78,1.))*(pow(max(dot(n,rim),0.),2.)*.20+fre*.16);
  return c+GLOW*emit*.45;
}

void main(){
  vec2 uv=vUv*2.-1.; const float T=.268;
  vec3 ro=(vec3(0,0,6.4)-uPos)*uRot, rd=normalize(vec3(uv*T,-1.))*uRot;
  vec4 acc=vec4(0.); // cor pre-multiplicada
  float px=T*2./uPx;

  // halo de pilulas macias atras da cabeca, que crescem com o som
  float tp=(-.30-ro.z)/rd.z; vec2 h=(ro+rd*tp).xy*vec2(1.,1.22);
  float R=length(h), an=atan(h.x,h.y); const float N=40.;
  float id=floor(an/6.2831853*N+.5), a0=id/N*6.2831853; vec2 dir=vec2(sin(a0),cos(a0));
  float x=abs(id)/(N*.5), b=band(.05+x*.75);
  float r0=1.16, len=.015+.012*sin(uTime*1.3+id*.9)+b*(.08+uLevel*.24);
  float along=dot(h,dir), side=abs(dot(h,vec2(dir.y,-dir.x)));
  float u=clamp((along-r0)/max(len,.001),0.,1.);
  float dRay=length(vec2(side,along-r0-u*max(len,0.)))-.030;
  float ray=smoothstep(px*6.,-px*2.,dRay)*(.80+uLevel*.20);
  vec3 rc=mix(BLUE,tint(vec3(.78,.94,1.)),clamp((along-r0)/.30,0.,1.));
  float halo=exp(-max(R-.95,0.)*4.2)*(.08+uLevel*.24)*smoothstep(1.62,1.2,R);
  acc=vec4(GLOW*halo,halo*.8);
  acc=mix(acc,vec4(rc,1.),ray);

  // rosto
  float t=5.2, best=1e3, bt=t; bool hit=false;
  float bq=dot(ro,rd), cq=dot(ro,ro)-1.35*1.35, disc=bq*bq-cq;
  if(disc>0.){ t=-bq-sqrt(disc); float end=-bq+sqrt(disc);
    for(int i=0;i<90;i++){ float d=map(ro+rd*t); if(d<best){best=d;bt=t;} if(d<.0012){hit=true;break;} t+=d*.82; if(t>end)break; } }
  float cov=hit?1.:smoothstep(px*9.,0.,best);
  if(cov>0.){ vec3 c=shade(ro+rd*(hit?t:bt),rd); c=clamp(c,0.,1.); acc=mix(acc,vec4(c,1.),cov); }
  gl_FragColor=acc*uFade;
}`;

export function createFace() {
  const U = {
    uTime: { value: 0 }, uLevel: { value: 0 }, uFade: { value: 0 }, uOpen: { value: 0 }, uWide: { value: 0 },
    uLid: { value: 0 }, uBrow: { value: 0 }, uPx: { value: 460 }, uGaze: { value: new THREE.Vector2() },
    uPos: { value: new THREE.Vector3() }, uRot: { value: new THREE.Matrix3() }, uBands: { value: new Float32Array(32) }, uTint: { value: matriz('azul') }, uCheek: { value: new THREE.Vector3(1, 0.70, 0.74) },
  };
  const scene = new THREE.Scene(), camera = new THREE.Camera();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: U, fragmentShader: FRAG,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  }));
  quad.frustumCulled = false;
  scene.add(quad);

  const rnd = (a, b) => a + Math.random() * (b - a);
  const look = { x: 0, y: 0 }, eye = { x: 0, y: 0 }, head = { x: 0, y: 0 };
  let nextLook = 0, nextBlink = 1.5, blinkAt = -9, open = 0, wide = 0, brow = 0, nod = 0;
  const euler = new THREE.Euler(), m4 = new THREE.Matrix4();
  const avg = (b, i, j) => { let s = 0; for (let k = i; k < j; k++) s += b[k]; return s / (j - i); };

  return {
    scene, camera,
    setColor(cor) {
      U.uTint.value.copy(matriz(cor));
      if (cor === 'vermelho') U.uCheek.value.set(1, 0.42, 0.46); // mais forte, para aparecer no visor vermelho
      else U.uCheek.value.set(1, 0.70, 0.74);
    },
    dispose() { quad.geometry.dispose(); quad.material.dispose(); },
    update(s) { // s: t, dt, level, bands, fade, mouth, px
      const { t, dt } = s, ease = (k) => 1 - Math.exp(-dt * k);
      // Olhar: os olhos vao primeiro, a cabeca acompanha devagar
      if (t > nextLook) {
        const front = Math.random() < (s.level > 0.15 ? 0.6 : 0.35); // falando, olha mais para voce
        look.x = front ? rnd(-0.08, 0.08) : rnd(-0.55, 0.55);
        look.y = front ? rnd(-0.04, 0.06) : rnd(-0.2, 0.22);
        if (Math.abs(look.x - head.x) > 0.4 && t - blinkAt > 1) nextBlink = t; // pisca ao virar
        nextLook = t + rnd(1.6, 4.2);
      }
      const sway = Math.sin(t * 0.55) * 0.13 + Math.sin(t * 0.23 + 1) * 0.08;
      head.x += (look.x * 0.445 + sway * 0.915 - head.x) * ease(2.2);
      head.y += (look.y * 0.28 - head.y) * ease(2.2);
      eye.x += (look.x + sway - eye.x) * ease(16);
      eye.y += (look.y - eye.y) * ease(16);
      // Piscada
      if (t > nextBlink) { blinkAt = t; nextBlink = t + (Math.random() < 0.18 ? 0.28 : rnd(2.2, 5.5)); }
      const b = (t - blinkAt) / 0.19, blink = b > 0 && b < 1 ? Math.sin(Math.PI * b) ** 0.7 : 0;
      // Boca: abre com o volume; sons agudos alargam, graves arredondam
      open += (s.mouth - open) * ease(s.mouth > open ? 34 : 19);
      const hi = avg(s.bands, 19, 29), lo = avg(s.bands, 4, 14);
      wide += ((s.mouth > 0.05 ? Math.max(-1, Math.min(1, (hi - lo * 0.62) * 3)) : 0.6) - wide) * ease(12);
      brow += ((s.level > 0.72 ? 1 : s.level * 0.5) - brow) * ease(5);
      nod += (s.mouth - nod) * ease(6);

      euler.set(-head.y - 0.02 + nod * 0.04, head.x, Math.sin(t * 0.41) * 0.035 - head.x * 0.15, 'YXZ');
      U.uRot.value.setFromMatrix4(m4.makeRotationFromEuler(euler));
      U.uPos.value.set(Math.sin(t * 0.37) * 0.05, Math.sin(t * 0.9) * 0.045 - 0.04 - (1 - s.fade) * 0.35, 0);
      U.uGaze.value.set((eye.x - head.x) * 0.95, (eye.y - head.y) * 0.95);
      U.uTime.value = t; U.uLevel.value = s.level; U.uFade.value = s.fade; U.uPx.value = s.px;
      U.uOpen.value = open; U.uWide.value = wide; U.uBrow.value = brow;
      const awake = Math.min(1, Math.max(0, (s.fade - 0.45) / 0.45)); // abre os olhos ao aparecer
      U.uLid.value = (0.92 + brow * 0.08) * awake * Math.max(0, 1 - blink * 1.15);
      U.uBands.value.set(s.bands);
    },
  };
}
