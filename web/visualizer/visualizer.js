// AKM Visualizer: Beat-synchrone Musikvideos im Look der AKM-Projekte.
// Rendering per WebGL2-Shader auf der GPU, Audio wird gestreamt (nicht dekodiert in den RAM),
// Spektrum und Wellenform gehen als kleine Textur an die GPU,
// Export per MediaRecorder (Hardware-Encoder) mit direktem Schreiben auf die Festplatte.
'use strict';

const $ = (s) => document.querySelector(s);
const canvas = $('#stage');
const statusEl = $('#status');
const setStatus = (t) => { statusEl.textContent = t; };

/* ---------- WebGL ---------- */
const gl = canvas.getContext('webgl2', {
  powerPreference: 'high-performance', antialias: false, alpha: false, depth: false, stencil: false,
  premultipliedAlpha: false, preserveDrawingBuffer: false,
});
if (!gl) {
  document.body.innerHTML = '<p style="padding:30px">Dieser Browser unterstützt kein WebGL2. Bitte aktuelles Chrome, Edge, Firefox oder Safari verwenden.</p>';
  throw new Error('no webgl2');
}
$('#gpuLbl').textContent = gl.getParameter(gl.RENDERER) || 'unbekannt';

const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

const PRELUDE = `#version 300 es
precision highp float;
uniform vec2 uRes, uTexRes, uLogoRes, uLogoPos;
uniform vec3 uAccent;
uniform float uTime, uBass, uMid, uHigh, uKick, uBeat, uInt, uGlitch, uStrobe, uHasTex, uHasText;
uniform float uWave, uEq, uRing, uPart, uScan, uGrain, uPulse, uHasLogo, uLogoSize, uLogoPulse, uLogoKey, uWaveY;
uniform sampler2D uTex, uText, uAudio, uLogo;
out vec4 o;
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+1.),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*n2(p); p=p*2.03+17.1; a*=.5; } return v; }
float concrete(vec2 p){ return fbm(p*6.)*.6+n2(p*90.)*.4; }
vec3 bg(vec2 uv){ vec2 s=uRes/uTexRes; float k=max(s.x,s.y); vec2 t=(uv-.5)*uRes/(uTexRes*k)+.5; return texture(uTex,t).rgb; }
float fq(float x){ return texture(uAudio, vec2(clamp(x,0.,1.), .25)).r; }
float wv(float x){ return texture(uAudio, vec2(clamp(x,0.,1.), .75)).r*2.-1.; }
float sdBox(vec2 p, vec2 b){ vec2 d=abs(p)-b; return length(max(d,0.))+min(max(d.x,d.y),0.); }
float sdStar5(vec2 p, float r, float rf){
  const vec2 k1=vec2(0.809016994375,-0.587785252292); const vec2 k2=vec2(-k1.x,k1.y);
  p.x=abs(p.x); p-=2.*max(dot(k1,p),0.)*k1; p-=2.*max(dot(k2,p),0.)*k2; p.x=abs(p.x); p.y-=r;
  vec2 ba=rf*vec2(-k1.y,k1.x)-vec2(0,1); float h=clamp(dot(p,ba)/dot(ba,ba),0.,r);
  return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y);
}
float sdTri(vec2 p, float r){ const float k=1.7320508; p.x=abs(p.x)-r; p.y=p.y+r/k;
  if(p.x+k*p.y>0.) p=vec2(p.x-k*p.y,-k*p.x-p.y)/2.; p.x-=clamp(p.x,-2.*r,0.); return -length(p)*sign(p.y); }
float person(vec2 q, float h){ q/=h;
  float body=sdBox(q-vec2(0.,.42),vec2(.1,.27))-.05; float head=length(q-vec2(0.,.83))-.08;
  float legs=sdBox(q-vec2(0.,.08),vec2(.07,.09)); return min(min(body,head),legs)*h; }
`;

// Effekte, Logo und Text werden über jede Szene gelegt.
const MAIN = `
void main(){
  vec2 fc0=gl_FragCoord.xy, uv0=fc0/uRes;
  vec2 fc=(fc0-.5*uRes)*(1.-uPulse*uKick*.035)+.5*uRes;
  vec2 uv=fc/uRes, p=(fc-.5*uRes)/min(uRes.x,uRes.y);
  float pw=1./min(uRes.x,uRes.y);
  vec3 c=scene(fc);
  if(uPart>.5){
    for(int L=0;L<3;L++){
      float fl=float(L), sc=7.+fl*6.;
      vec2 q=uv*vec2(uRes.x/uRes.y,1.)*sc+vec2(fl*7.3,-uTime*(.18+fl*.1));
      vec2 id=floor(q), f=fract(q)-.5; float h=h21(id+fl*13.);
      if(h>.6){
        vec2 of=vec2(h21(id+3.1),h21(id+7.7))-.5; of.x+=sin(uTime*1.3+h*20.)*.12;
        float d=length(f-of*.7), sz=.025+.04*h21(id+1.9);
        float tw=.55+.45*sin(uTime*(3.+h*5.)+h*40.);
        c+=uAccent*(smoothstep(sz,0.,d)+.25*smoothstep(sz*3.,0.,d))*tw*(.45+uKick*.9)*(1.-fl*.25)*uInt;
      }
    }
  }
  if(uRing>.5){
    float r=length(p), a=atan(p.x,p.y), x=abs(a)/3.14159;
    float seg=floor(x*48.), g=abs(fract(x*48.)-.5), R=.3, len=fq((seg+.5)/48.*.8)*.16*uInt+.004;
    c=mix(c, uAccent*1.15, step(g,.32)*step(R,r)*step(r,R+len)*.9);
    c+=uAccent*smoothstep(1.5*pw,0.,abs(r-R+.01))*.5;
  }
  if(uEq>.5 && uv0.x>.07 && uv0.x<.93){
    float N=56., xi=(uv0.x-.07)/.86*N, i=floor(xi), g=abs(fract(xi)-.5);
    float h=fq((i+.5)/N*.85)*.24*uInt, y=uv0.y-.07, seg=step(fract(y/.011),.72);
    vec3 col=mix(uAccent, vec3(1.), smoothstep(.12,.24,y));
    c=mix(c, col, step(g,.36)*step(0.,y)*step(y,h)*seg*.92);
    c=mix(c, uAccent*.5, step(g,.36)*step(y,0.)*step(-h*.35,y)*seg*.35);
  }
  if(uWave>.5){
    float d=abs(uv0.y-uWaveY-wv(uv0.x)*.11*uInt)*1080.;
    c+=uAccent*(smoothstep(2.5,0.,d)*1.2+exp(-d*.08)*.22);
  }
  if(uHasLogo>.5){
    float sz=uLogoSize*(1.+uKick*.07*uLogoPulse);
    vec2 lp=(fc0-uLogoPos*uRes)/(min(uRes.x,uRes.y)*sz);
    float asp=uLogoRes.x/uLogoRes.y;
    vec2 luv=asp>1.?vec2(lp.x,lp.y*asp)+.5:vec2(lp.x/asp,lp.y)+.5;
    if(luv.x>0.&&luv.y>0.&&luv.x<1.&&luv.y<1.){
      vec4 L=texture(uLogo,luv); float al=L.a;
      if(uLogoKey>2.5) al*=smoothstep(.5,.49,length(luv-.5));
      else if(uLogoKey>1.5) al*=smoothstep(.97,.86,min(L.r,min(L.g,L.b)))+step(.12,max(L.r,max(L.g,L.b))-min(L.r,min(L.g,L.b)));
      else if(uLogoKey>.5) al*=smoothstep(.04,.16,max(L.r,max(L.g,L.b)));
      c=mix(c,L.rgb,clamp(al,0.,1.)); }
  }
  vec4 tx=texture(uText, uv0); c=mix(c, tx.rgb, tx.a*uHasText);
  if(uScan>.5) c*=.82+.18*sin(fc0.y*1.5708);
  vec2 vp=(fc0-.5*uRes)/min(uRes.x,uRes.y);
  c*=1.-.45*dot(vp*.8,vp*.8);
  c+=(h21(fc0+fract(uTime)*100.)-.5)*(uGrain>.5?.1:.025);
  c+=FLASH*uStrobe*uKick*uKick*uKick;
  o=vec4(clamp(c,0.,1.),1.);
}`;

const SCENES = {
  // Andy Kay · Deep Motion: Kupferringe, Betonpfeiler, Rostbalken, Eckwinkel (Rost / Kupfer / Beton)
  andykay: `
const vec3 FLASH=vec3(.9,.6,.45);
vec3 scene(vec2 fc){
  vec2 uv=fc/uRes, p=(fc-.5*uRes)/min(uRes.x,uRes.y); float pw=1./min(uRes.x,uRes.y);
  p*=1.-.02*sin(uTime*.1);
  vec3 rust=vec3(.5,.11,.06), copper=vec3(.8,.48,.32), stone=vec3(.42,.37,.32);
  vec3 c=vec3(.045,.032,.027)+rust*smoothstep(.55,.85,fbm(p*2.2+vec2(uTime*.01,0.)))*.55;
  c*=.8+.4*n2(p*60.);
  if(uHasTex>.5){ c=mix(c, bg(uv)*vec3(1.,.8,.7)*.8, .6); }
  float r=length(p), a=atan(p.y,p.x);
  for(int i=0;i<6;i++){
    float fi=float(i), R=.2+fi*.055, dir=mod(fi,2.)*2.-1.;
    float dash=step(.35, fract(a/6.2832*(14.+fi*6.)+uTime*.02*dir*(1.+fi*.3)));
    c+=copper*smoothstep(1.6*pw*(1.+fi*.4),0.,abs(r-R))*(.16+.26*dash)*(1.+uBass*.8*uInt);
  }
  c=mix(c, copper*.32*(.5+fbm(vec2(a*8.,r*30.))), smoothstep(.014,0.,abs(r-.5))*.8);
  float dr=sin(uTime*.07)*.02;
  for(int k=0;k<4;k++){
    float fk=float(k), sx=fk<2.?-1.:1., inner=mod(fk,2.);
    vec2 cen=vec2(sx*(inner>.5?.12:.3)+dr*(inner>.5?1.:-.5), inner>.5?0.:(sx*.05));
    vec2 b=vec2(inner>.5?.05:.035, inner>.5?.62:.5);
    vec2 q=p-cen;
    float d=max(sdBox(q,b), dot(vec2(q.x*sx,q.y), normalize(vec2(1.,1.)))-(b.x+b.y)*.62);
    vec3 col=stone*(.4+.65*concrete(q+fk*3.1))*(1.+.35*step(q.x*sx,-b.x+.006));
    col*=1.-.6*smoothstep(1.5*pw,0.,abs(q.x-sx*b.x*.35));
    c=mix(c, col, smoothstep(pw,-pw,d));
  }
  for(int k=0;k<8;k++){
    float fk=float(k);
    float y=(h21(vec2(fk,1.))-.5)*1.15, hw=.05+h21(vec2(fk,2.))*.15;
    float x=(h21(vec2(fk,3.))-.5)*1.3+sin(uTime*.05+fk)*.03, hh=.011+.01*h21(vec2(fk,4.));
    float hit=step(abs(mod(uBeat,8.)-fk),.1);
    vec2 q=p-vec2(x,y);
    float d=sdBox(q, vec2(hw+hit*uKick*.06*uInt, hh));
    c=mix(c, rust*(.6+.7*fbm(q*vec2(8.,40.)))*(1.+hit*uKick*1.4), smoothstep(pw,-pw,d));
  }
  c+=copper*.8*(smoothstep(pw*1.2,0.,abs(p.x))*step(abs(p.y),.02)+smoothstep(pw*1.2,0.,abs(p.y))*step(abs(p.x),.02));
  c=mix(c, copper, smoothstep(pw,-pw,sdBox(vec2(p.x,abs(p.y)-.19),vec2(.006))));
  vec2 e=min(uv,1.-uv)*uRes*pw;
  float corner=(step(abs(e.x-.035),pw)*step(.035,e.y)*step(e.y,.075))+(step(abs(e.y-.035),pw)*step(.035,e.x)*step(e.x,.075));
  c+=copper*.6*corner;
  return c;
}`,
  // Comrade East: Beton, Zahnrad, roter Stern mit Facetten, Flügelstreifen, Spektrum-Ticks (Rot / Schwarz / Creme / Stahl)
  comrade: `
const vec3 FLASH=vec3(1.,.2,.15);
vec3 scene(vec2 fc){
  vec2 uv=fc/uRes, p=(fc-.5*uRes)/min(uRes.x,uRes.y); float pw=1./min(uRes.x,uRes.y);
  vec3 red=vec3(.84,.08,.07), cream=vec3(.93,.9,.83), steel=vec3(.62,.62,.6);
  float con=concrete(p*.7), drip=fbm(vec2(p.x*24.,p.y*1.5+3.));
  vec3 c=vec3(.06+.09*con)*(.75+.35*drip);
  if(uHasTex>.5){ float l=dot(bg(uv),vec3(.3,.59,.11)); c=mix(c, vec3(smoothstep(.1,.9,l))*.7, .7); }
  c=mix(c, red*(.5+.5*con), step(abs(uv.x-.85),.022)*(.6+.3*drip));
  float r=length(p), a=atan(p.y,p.x)+uTime*.05+uKick*.03*uInt;
  float outer=.37+.035*step(.5,fract(a/6.2832*18.));
  c=mix(c, steel*(.3+.7*concrete(p*1.3+5.)), step(.3,r)*step(r,outer));
  c=mix(c, vec3(.02)+.03*con, step(r,.3));
  c=mix(c, vec3(.01), smoothstep(2.*pw,0.,abs(r-.3)));
  float ta=atan(p.x,p.y), tx=abs(ta)/3.14159, ti=floor(tx*20.), tg=abs(fract(tx*20.)-.5);
  float lvl=fq((ti+.5)/20.*.7);
  c=mix(c, red*(.25+1.2*smoothstep(.15,.6,lvl*uInt)), step(tg,.25)*step(.25,r)*step(r,.285));
  vec2 q=vec2(abs(p.x),p.y);
  for(int i=0;i<3;i++){
    float fi=float(i), y=.06-fi*.06, len=(.36-fi*.08)*(.85+.3*uBass*uInt);
    float sl=(q.x-.4)*.12;
    float d=sdBox(vec2(q.x-(.4+len*.5), p.y-y+sl), vec2(len*.5,.017));
    c=mix(c, (i==0?cream:steel)*(.65+.45*concrete(p*2.+fi)), smoothstep(pw,-pw,d));
    float d2=sdBox(vec2(q.x-(.4+len*.3), p.y-y+sl+.026), vec2(len*.3,.005));
    c=mix(c, red, smoothstep(pw,-pw,d2));
  }
  vec2 sp=p/(1.+uKick*.08*uInt);
  float d=sdStar5(sp,.2,.45);
  float f=fract(atan(sp.x,sp.y)/6.2832*5.);
  vec3 sc=(f<.5?red*1.05:red*.6)*(.85+.3*concrete(sp*2.));
  c=mix(c, cream, smoothstep(pw,-pw,d-.012));
  c=mix(c, sc, smoothstep(pw,-pw,d));
  return c;
}`,
  // AK UNIT: Eklipse zwischen Monolithen, Rahmen-Tunnel mit rotem Ende, Dreiecks-Sigille (Schwarz / Weiß / Rot), harter Schnitt alle 32 Beats
  akunit: `
const vec3 FLASH=vec3(1.);
vec3 scene(vec2 fc){
  vec2 uv=fc/uRes, p=(fc-.5*uRes)/min(uRes.x,uRes.y); float pw=1./min(uRes.x,uRes.y);
  vec3 red=vec3(.86,.07,.07);
  float mode=mod(floor(uBeat/32.),3.);
  vec3 c;
  if(mode<.5){
    float hz=-.12, sr=length(p-vec2(0.,.1));
    c=mix(vec3(.02), vec3(.78), exp(-sr*2.6)*.9);
    c+=fbm(p*3.+vec2(uTime*.02,0.))*.12*smoothstep(.9,0.,sr);
    float R=.095*(1.+uBass*.06*uInt);
    c+=vec3(1.)*exp(-max(sr-R,0.)*26.)*(.55+uKick*.6*uInt);
    c=mix(c, vec3(.01), smoothstep(pw,-pw,sr-R));
    if(p.y<hz){
      float d=hz-p.y;
      c=vec3(.04)+.07*fbm(vec2(p.x*5./(d+.05), d*30.));
      c+=vec3(.55)*exp(-abs(p.x)*6.)*exp(-d*7.)*.7;
    }
    float zmin=99.; vec3 bc=vec3(0.); float ax=abs(p.x);
    for(int k=0;k<10;k++){
      float fk=float(k), raw=fk*.6-uTime*.15, z=mod(raw,6.)+.4, s=1./z;
      float cyc=floor(raw/6.), xin=.2*s+.02, top=hz+(.3+.35*h21(vec2(fk+(p.x>0.?17.:0.),cyc)))*s, bot=hz-.1*s;
      if(ax>xin && p.y<top && p.y>bot && z<zmin){
        zmin=z; float edge=exp(-(ax-xin)*z*40.);
        bc=vec3(.06)+vec3(.3)*edge*exp(-z*.3)+.05*fbm(p*20.);
      }
    }
    if(zmin<98.) c=mix(bc, vec3(.5), clamp((zmin-.4)*.09,0.,.55));
    c=mix(c, vec3(0.), smoothstep(pw,-pw,person(p-vec2(0.,hz-.035),.1)));
  } else if(mode<1.5){
    float d=max(abs(p.x)*.8,abs(p.y)), z=.12/max(d,.001)+uTime*.6;
    float line=smoothstep(.5-1.5*fwidth(z),.5,abs(fract(z)-.5));
    c=vec3(.015)+vec3(.85)*line*smoothstep(.02,.3,d)*(.4+.6*fbm(p*30.));
    c+=red*exp(-d*13.)*(1.+uKick*1.5*uInt)*1.3;
    c=mix(c, red*1.2, smoothstep(pw,-pw,sdBox(p,vec2(.034,.05))));
    c=mix(c, vec3(0.), smoothstep(pw,-pw,person(p-vec2(0.,-.048),.075)));
    if(p.y<-.05) c*=.75;
  } else {
    c=vec3(.015);
    float dust=fbm(p*3.+vec2(uTime*.03,-uTime*.02))*fbm(p*7.-uTime*.05)*2.;
    c+=red*smoothstep(.2,.7,dust)*.75*smoothstep(.35,-.45,p.y);
    float mt=-.24+.2*exp(-abs(p.x+.08)*3.2)+.05*fbm(vec2(p.x*6.,1.));
    c=mix(c, vec3(.02)+red*.22*fbm(p*12.)*smoothstep(-.5,mt,p.y), step(p.y,mt));
    vec2 sq=p-vec2(0.,.08); float r=length(sq), a=atan(sq.y,sq.x);
    for(int i=0;i<3;i++){ float fi=float(i), R=.28+fi*.045, dir=mod(fi,2.)*2.-1.;
      c+=red*smoothstep(1.6*pw,0.,abs(r-R))*(.35+.6*step(.35,fract(a/6.2832*(24.+fi*12.)+uTime*.04*dir))); }
    c+=red*smoothstep(2.2*pw,0.,abs(sdTri(vec2(sq.x,-sq.y),.19)))*1.3;
    c=mix(c, red*1.3, smoothstep(pw,-pw,length(sq-vec2(0.,-.01))-.024*(1.+uKick*.5*uInt)));
  }
  if(uHasTex>.5){ float l=dot(bg(uv),vec3(.3,.59,.11)); c=max(c, vec3(l)*.45); }
  return c;
}`,
  // PHASE//FORGE: Black-Metal-Emblem mit Ringen, Bolzen, Spitzen und orangem Kreuz; im Wechsel Bunker-Tunnel
  phaseforge: `
const vec3 FLASH=vec3(1.,.6,.25);
vec3 scene(vec2 fc){
  vec2 blk=floor(fc/vec2(uRes.x/14.,uRes.y/26.));
  float on=step(1.-(uGlitch*uKick*.55+uGlitch*.02), h21(blk+floor(uTime*14.)));
  fc.x+=on*(h21(blk*1.7+3.)-.5)*uRes.x*.2;
  vec2 uv=fc/uRes, p=(fc-.5*uRes)/min(uRes.x,uRes.y); float pw=1./min(uRes.x,uRes.y);
  vec3 org=vec3(1.,.45,.08);
  float mode=mod(floor(uBeat/32.),2.);
  vec3 c;
  if(mode<.5){
    c=vec3(.03)+vec3(.05)*fbm(p*8.)+vec3(.035)*fbm(vec2(p.x*70.,p.y*3.)+3.);
    c+=org*.13*smoothstep(.72,.95,fbm(p*14.+7.));
    float r=length(p), a=atan(p.y,p.x);
    float lit=dot(p/max(r,1e-4), normalize(vec2(-.6,.8)));
    for(int i=0;i<3;i++){
      float fi=float(i), R=.2+fi*.11, w=.02+fi*.007, dir=mod(fi,2.)*2.-1.;
      float gap=step(.1,fract(a/6.2832*4.+uTime*.03*dir*(1.+fi*.5)+uKick*.02*dir));
      float dd=abs(r-R)-w, bev=clamp((r-R)/w,-1.,1.);
      vec3 mc=vec3(.33,.32,.31)*(.45+.6*fbm(vec2(a*20.,r*60.)))*(1.+.55*lit*bev);
      c=mix(c, mc, smoothstep(pw,-pw,dd)*gap);
      c+=vec3(.25)*smoothstep(2.*pw,0.,abs(dd))*gap*max(lit,0.);
    }
    float ba=(floor(a/6.2832*12.)+.5)*6.2832/12.;
    vec2 bp=vec2(cos(ba),sin(ba))*.42;
    c=mix(c, vec3(.55)*(1.+.4*dot(normalize(p-bp+1e-4),vec2(-.6,.8))), smoothstep(pw,-pw,length(p-bp)-.009));
    float dV=abs(p.x)/.032+abs(abs(p.y)-.34)/.12-1., dH=abs(p.y)/.032+abs(abs(p.x)-.34)/.12-1.;
    c=mix(c, vec3(.5)*(p.x>0.?.6:1.)*(.7+.4*fbm(p*40.)), smoothstep(.04,-.04,dV));
    c=mix(c, vec3(.5)*(p.y>0.?1.:.6)*(.7+.4*fbm(p*40.)), smoothstep(.04,-.04,dH));
    float k=1.+uKick*1.6*uInt;
    float glw=exp(-abs(p.x)*230.)*exp(-abs(p.y)*6.)+exp(-abs(p.y)*230.)*exp(-abs(p.x)*6.);
    c+=org*(glw*.9+exp(-r*30.)*1.2)*k+vec3(1.,.85,.6)*exp(-r*90.)*k;
  } else {
    p*=rot(sin(uTime*.1)*.1);
    float d=max(abs(p.x),abs(p.y)), z=.22/max(d,.002)+uTime*1.1+uBass*.4;
    float lines=smoothstep(.42,.49,abs(fract(z)-.5));
    c=vec3(fbm(vec2(atan(p.y,p.x)*4.,z*1.5))*.2)*smoothstep(0.,.45,d);
    c+=vec3(.75,.72,.7)*lines*smoothstep(.02,.5,d)*(.25+uKick*.9*uInt);
    float lamp=step(abs(p.x),p.y)*step(.85,fract(z*.5))*smoothstep(.04,.3,d);
    c+=org*lamp*(.6+uKick*.6);
    c+=org*exp(-d*12.)*(.5+uKick*1.2*uInt);
  }
  if(uHasTex>.5){ float l=dot(bg(uv),vec3(.3,.59,.11)); c=max(c*.8, vec3(l)*vec3(.9,.8,.7)*.6); }
  c+=on*.15*org;
  return c;
}`,
};

const PRESETS = {
  andykay: { textPos: 'mitte', artist: 'Andy Kay', intensity: 1, strobe: 0.1, glitch: 0.1, accent: [0.8, 0.48, 0.32],
    fx: { wave: 1, eq: 0, ring: 0, part: 1, scan: 0, grain: 1, pulse: 1 },
    prompt: 'Brutalist industrial abstract, slow dolly past weathered concrete pillars, thin copper circular dials rotating in the dark, rusted red horizontal bars, deep brown and black palette with copper highlights, subtle dust in volumetric light, hypnotic deep house mood, smooth camera, 35mm grain, seamless loop, no text, 4K' },
  comrade: { textPos: 'mitte', artist: 'Comrade East', intensity: 1.1, strobe: 0.5, glitch: 0.2, accent: [0.86, 0.1, 0.08],
    fx: { wave: 1, eq: 1, ring: 0, part: 0, scan: 1, grain: 1, pulse: 1 },
    prompt: 'Black-and-white 1980s industrial landscape at night, mining headframe and cooling towers, smoke, barbed wire fence under floodlights, heroic concrete statue silhouette, grainy high-contrast film, a single red accent light, Eastern Bloc constructivist mood, classic EBM atmosphere, slow push-in, seamless loop, no text, 4K' },
  akunit: { textPos: 'oben', artist: 'AK UNIT', intensity: 1, strobe: 0.2, glitch: 0.3, accent: [0.86, 0.08, 0.08],
    fx: { wave: 0, eq: 0, ring: 0, part: 1, scan: 0, grain: 1, pulse: 1 },
    prompt: 'Cinematic dark wave scene: lone figure in a long coat standing in a corridor of giant black monoliths, black eclipse sun with bright white corona, fog, wet reflective ground, monochrome black and white with a subtle red glow, slow forward camera, melancholic and epic, film grain, seamless loop, no text, 4K' },
  phaseforge: { textPos: 'mitte', artist: 'PHASE//FORGE', intensity: 1.2, strobe: 0.7, glitch: 0.45, accent: [1.0, 0.48, 0.1],
    fx: { wave: 0, eq: 0, ring: 1, part: 1, scan: 0, grain: 1, pulse: 1 },
    prompt: 'Dark underground bunker corridor, rusted black steel walls, glowing orange embers drifting, orange industrial lamps flickering, heavy metal doors, haze, raw dark techno atmosphere, black metal look with orange glow only, slow push-in camera, gritty 16mm, seamless loop, no text, 4K' },
};
const NEGATIVE = 'text, watermark, logo, subtitles, blurry, low quality, distorted faces, extra limbs, flicker';
const FX = [['wave', 'Waveform'], ['eq', 'Equalizer'], ['ring', 'Kreis-Spektrum'], ['part', 'Partikel / Funken'],
  ['scan', 'Scanlines'], ['grain', 'Filmkorn'], ['pulse', 'Kamera-Puls']];

function compile(type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
const vs = compile(gl.VERTEX_SHADER, VERT);
const UNIFORMS = ['uRes', 'uTexRes', 'uLogoRes', 'uLogoPos', 'uAccent', 'uTime', 'uBass', 'uMid', 'uHigh', 'uKick', 'uBeat', 'uInt',
  'uGlitch', 'uStrobe', 'uHasTex', 'uHasText', 'uWave', 'uEq', 'uRing', 'uPart', 'uScan', 'uGrain', 'uPulse', 'uHasLogo', 'uLogoSize',
  'uLogoPulse', 'uLogoKey', 'uWaveY', 'uTex', 'uText', 'uAudio', 'uLogo'];
const programs = {};
for (const [name, body] of Object.entries(SCENES)) {
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, PRELUDE + body + MAIN));
  gl.bindAttribLocation(p, 0, 'a');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; for (const n of UNIFORMS) u[n] = gl.getUniformLocation(p, n);
  programs[name] = { p, u };
}

const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

function makeTex() {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
  return t;
}
const bgTex = makeTex();
const textTex = makeTex();
const logoTex = makeTex();
// Spektrum (Zeile 0, logarithmisch) und Wellenform (Zeile 1) als 512×2-Textur: 1 KB pro Bild
const AUD_W = 512;
const audioBuf = new Uint8Array(AUD_W * 2);
for (let i = 0; i < AUD_W; i++) audioBuf[AUD_W + i] = 128;
const audioTex = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, audioTex);
gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, AUD_W, 2, 0, gl.RED, gl.UNSIGNED_BYTE, audioBuf);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

/* ---------- Zustand ---------- */
const state = {
  preset: 'andykay', hasTex: 0, texW: 1, texH: 1, bgVideo: null, hasLogo: 0, logoW: 1, logoH: 1,
  bass: 0, mid: 0, high: 0, bassAvg: 0, prevBass: 0, kick: 0, beats: 0, lastBeat: -1,
  recording: false,
};

/* ---------- Audio ---------- */
const audio = new Audio();
audio.preload = 'auto';
let actx = null, analyser = null, elemSrc = null, liveSrc = null, liveStream = null, recDest = null, freq = null;
let bands = null;

function ensureAudio() {
  if (actx) return;
  actx = new AudioContext({ latencyHint: 'playback' });
  analyser = actx.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.55;
  recDest = actx.createMediaStreamDestination();
  elemSrc = actx.createMediaElementSource(audio);
  elemSrc.connect(analyser); elemSrc.connect(actx.destination); elemSrc.connect(recDest);
  freq = new Uint8Array(analyser.frequencyBinCount);
  const hz = actx.sampleRate / analyser.fftSize;
  const r = (a, b) => [Math.max(1, Math.round(a / hz)), Math.max(2, Math.round(b / hz))];
  bands = { bass: r(35, 150), mid: r(300, 2000), high: r(4000, 12000) };
}

function bandAvg([a, b]) { let s = 0; for (let i = a; i < b; i++) s += freq[i]; return s / ((b - a) * 255); }

function analyse(dt, now) {
  if (!analyser) { state.kick *= Math.exp(-dt * 7); return; }
  analyser.getByteFrequencyData(freq);
  const bass = bandAvg(bands.bass), mid = bandAvg(bands.mid), high = bandAvg(bands.high);
  const k = Math.min(1, dt * 12);
  state.bass += (bass - state.bass) * k; state.mid += (mid - state.mid) * k; state.high += (high - state.high) * k;
  state.bassAvg += (bass - state.bassAvg) * Math.min(1, dt * 2.5);
  const sens = +$('#sens').value;
  if (bass > state.bassAvg * sens && bass > 0.22 && bass > state.prevBass && now - state.lastBeat > 0.22) {
    state.kick = 1; state.beats++; state.lastBeat = now;
  }
  state.prevBass = bass;
  state.kick *= Math.exp(-dt * 7);
}

let trackName = '';
$('#audioFile').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return;
  stopLive();
  if (audio.src) URL.revokeObjectURL(audio.src);
  audio.src = URL.createObjectURL(f); // gestreamt von der Platte, kein Dekodieren in den RAM
  trackName = f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ');
  $('#titleIn').value = trackName.replace(/^.*?\s-\s/, '');
  $('#playBtn').disabled = false; $('#seek').disabled = false; $('#recBtn').disabled = false;
  $('#hello').hidden = true;
  setStatus('Track geladen: ' + f.name);
  drawText();
});

$('#playBtn').addEventListener('click', async () => {
  ensureAudio(); await actx.resume();
  if (audio.paused) audio.play(); else audio.pause();
});
audio.addEventListener('play', () => { $('#playBtn').textContent = '❚❚'; if (state.bgVideo) state.bgVideo.play(); });
audio.addEventListener('pause', () => { $('#playBtn').textContent = '▶'; if (state.bgVideo && !liveSrc) state.bgVideo.pause(); });
audio.addEventListener('ended', () => { if (state.recording && !liveSrc) stopRec(); });
$('#seek').addEventListener('input', (e) => { if (audio.duration) audio.currentTime = (e.target.value / 1000) * audio.duration; });

const fmt = (s) => { s = Math.max(0, s | 0); return `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`; };

async function startLive() {
  ensureAudio(); await actx.resume();
  try {
    liveStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (err) { setStatus('Kein Zugriff auf den Audio-Eingang: ' + err.message); return; }
  audio.pause();
  liveSrc = actx.createMediaStreamSource(liveStream);
  liveSrc.connect(analyser); liveSrc.connect(recDest); // nicht auf die Lautsprecher: keine Rückkopplung
  $('#liveBtn').classList.add('on'); $('#liveBtn').textContent = 'Live-Eingang aktiv (beenden)';
  $('#recBtn').disabled = false; $('#hello').hidden = true;
  if (state.bgVideo) state.bgVideo.play();
  setStatus('Live-Eingang läuft. Aufnahme läuft, bis du sie stoppst.');
}
function stopLive() {
  if (!liveSrc) return;
  liveSrc.disconnect(); liveStream.getTracks().forEach((t) => t.stop());
  liveSrc = null; liveStream = null;
  $('#liveBtn').classList.remove('on'); $('#liveBtn').textContent = 'Live-Eingang (Mikro / Line-In)';
  if (!audio.src) $('#recBtn').disabled = true;
}
$('#liveBtn').addEventListener('click', () => (liveSrc ? stopLive() : startLive()));

/* ---------- Preset / Regler / Effekte ---------- */
$('#fxList').innerHTML = FX.map(([id, name]) => `<label><input type="checkbox" id="fx-${id}"> ${name}</label>`).join('');
const fxOn = {};
FX.forEach(([id]) => { const el = $('#fx-' + id); el.addEventListener('change', () => { fxOn[id] = el.checked ? 1 : 0; }); });
function applyPreset(name, setSliders) {
  state.preset = name;
  document.querySelectorAll('.preset').forEach((b) => b.classList.toggle('active', b.dataset.p === name));
  const P = PRESETS[name];
  if (setSliders) {
    $('#intensity').value = P.intensity; $('#strobe').value = P.strobe; $('#glitch').value = P.glitch;
    FX.forEach(([id]) => { fxOn[id] = P.fx[id]; $('#fx-' + id).checked = !!P.fx[id]; });
    $('#textPos').value = P.textPos;
  }
  $('#artistIn').value = P.artist;
  $('#promptBox').value = P.prompt + '\n\nNegative prompt: ' + NEGATIVE;
  drawText();
}
$('#presets').addEventListener('click', (e) => { const b = e.target.closest('.preset'); if (b) applyPreset(b.dataset.p, true); });
$('#copyPrompt').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#promptBox').value); setStatus('Prompt kopiert.'); }
  catch { $('#promptBox').select(); document.execCommand('copy'); setStatus('Prompt kopiert.'); }
});

/* ---------- Hintergrund und Logo (liegen danach nur im Grafikspeicher) ---------- */
const MAX_TEX = 2048;
async function loadBitmap(f, max) {
  // ImageBitmap ignoriert UNPACK_FLIP_Y, deshalb hier direkt gespiegelt laden.
  const probe = await createImageBitmap(f);
  const sc = Math.min(1, max / Math.max(probe.width, probe.height));
  const opts = { imageOrientation: 'flipY', premultiplyAlpha: 'none', resizeQuality: 'high',
    resizeWidth: Math.round(probe.width * sc), resizeHeight: Math.round(probe.height * sc) };
  const bmp = await createImageBitmap(probe, opts); probe.close();
  return bmp;
}
$('#bgFile').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  await setBgFile(f);
  e.target.value = '';
});
async function setBgFile(f) {
  clearBg();
  if (f.type.startsWith('video/')) {
    const v = document.createElement('video');
    v.muted = true; v.loop = true; v.playsInline = true; v.src = URL.createObjectURL(f);
    await new Promise((res) => { v.onloadeddata = res; v.onerror = res; });
    state.bgVideo = v; state.texW = v.videoWidth || 1; state.texH = v.videoHeight || 1;
    if (!audio.paused || liveSrc) v.play(); else v.currentTime = 0.01;
  } else {
    const bmp = await loadBitmap(f, MAX_TEX);
    gl.bindTexture(gl.TEXTURE_2D, bgTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    state.texW = bmp.width; state.texH = bmp.height; bmp.close();
  }
  state.hasTex = 1; $('#bgClear').hidden = false;
}
// Übergabe aus „KI-Clips“: Der zuletzt gewählte Clip liegt in IndexedDB und wird hier als Hintergrund gesetzt.
async function takeKiClip() {
  if (location.hash !== '#ki') return;
  history.replaceState(null, '', location.pathname);
  const blob = await new Promise((res) => {
    const rq = indexedDB.open('akm-studio', 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore('handoff');
    rq.onerror = () => res(null);
    rq.onsuccess = () => {
      const tx = rq.result.transaction('handoff', 'readonly').objectStore('handoff').get('clip');
      tx.onsuccess = () => res(tx.result || null); tx.onerror = () => res(null);
    };
  });
  if (blob) { await setBgFile(new File([blob], 'ki-clip.mp4', { type: blob.type || 'video/mp4' })); setStatus('KI-Clip als Hintergrund geladen.'); }
}
function clearBg() {
  if (state.bgVideo) { state.bgVideo.pause(); URL.revokeObjectURL(state.bgVideo.src); state.bgVideo.removeAttribute('src'); state.bgVideo.load(); state.bgVideo = null; }
  state.hasTex = 0; $('#bgClear').hidden = true;
}
$('#bgClear').addEventListener('click', clearBg);

$('#logoFile').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  const bmp = await loadBitmap(f, 1024);
  gl.bindTexture(gl.TEXTURE_2D, logoTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
  state.logoW = bmp.width; state.logoH = bmp.height; bmp.close();
  state.hasLogo = 1; $('#logoClear').hidden = false; $('#logoOpts').hidden = false;
  e.target.value = '';
  setStatus('Logo geladen. Am besten ein PNG mit transparentem Hintergrund.');
});
$('#logoClear').addEventListener('click', () => { state.hasLogo = 0; $('#logoClear').hidden = true; $('#logoOpts').hidden = true; });
const LOGO_POS = { mitte: [0.5, 0.5], oben: [0.5, 0.74], unten: [0.5, 0.24], ecke: [0.88, 0.14], eckeoben: [0.88, 0.86] };

/* ---------- Text im Stil der Projekte (einmal gezeichnet, dann Textur auf der GPU) ---------- */
const tc = document.createElement('canvas');
const tctx = tc.getContext('2d');
function spaced(x, v) { if ('letterSpacing' in x) x.letterSpacing = v; }
function metalGrad(x, y0, y1, top, bot) { const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, top); g.addColorStop(0.55, bot); g.addColorStop(1, top); return g; }
function drawStarWings(x, cx, cy, s, col) {
  x.fillStyle = col; x.beginPath();
  for (let i = 0; i < 10; i++) { const r = i % 2 ? 5.5 * s : 14 * s, a = -Math.PI / 2 + (i * Math.PI) / 5; x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
  x.closePath(); x.fill();
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    const len = (70 - i * 16) * s, y = cy - 6 * s + i * 7 * s, x0 = cx + side * 22 * s;
    x.beginPath(); x.moveTo(x0, y); x.lineTo(x0 + side * len, y); x.lineTo(x0 + side * (len - 5 * s), y + 3.6 * s); x.lineTo(x0, y + 3.6 * s); x.closePath(); x.fill();
  }
}
function drawText() {
  tc.width = Math.round(canvas.width / 2); tc.height = Math.round(canvas.height / 2);
  const w = tc.width, h = tc.height, x = tctx;
  x.clearRect(0, 0, w, h);
  const artist = $('#artistIn').value.trim().toUpperCase();
  const title = $('#titleIn').value.trim().toUpperCase();
  const extra = $('#extraIn').value.trim().toUpperCase();
  if ($('#showText').checked && (artist || title)) {
    const s = Math.min(w, h) / 540, cx = w / 2;
    const pos = $('#textPos').value, cy = pos === 'unten' ? h * 0.8 : pos === 'oben' ? h * 0.17 : h * 0.5;
    x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.shadowBlur = 0;
    switch (state.preset) {
      case 'andykay': {
        spaced(x, `${5 * s}px`); x.font = `700 ${50 * s}px Cinzel, Georgia, serif`;
        x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 10 * s;
        x.fillStyle = metalGrad(x, cy - 45 * s, cy, '#ffffff', '#cfd2d4'); x.fillText(artist, cx, cy);
        x.shadowBlur = 6 * s; spaced(x, `${1.5 * s}px`); x.font = `italic 600 ${22 * s}px Barlow, sans-serif`; x.fillStyle = '#f4f1ec';
        x.fillText(title, cx, cy + 38 * s);
        if (extra) { x.shadowBlur = 0; spaced(x, `${5 * s}px`); x.font = `500 ${11 * s}px "IBM Plex Mono", monospace`; x.fillStyle = '#c98a62'; x.fillText(extra, cx, cy + 62 * s); }
        break; }
      case 'comrade': {
        drawStarWings(x, cx, cy - 62 * s, s, '#ece6d6');
        spaced(x, `${3 * s}px`); x.font = `700 ${54 * s}px Oswald, "Arial Narrow", sans-serif`;
        x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = 8 * s; x.fillStyle = '#ece6d6'; x.fillText(artist, cx, cy);
        x.shadowBlur = 0; spaced(x, `${7 * s}px`); x.font = `500 ${14 * s}px Oswald, "Arial Narrow", sans-serif`;
        const sub = title || 'ELECTRO BODY MUSIC', sw = x.measureText(sub).width;
        x.fillStyle = '#ece6d6'; x.fillText(sub, cx, cy + 28 * s);
        x.fillRect(cx - sw / 2 - 46 * s, cy + 23 * s, 34 * s, 1.5 * s); x.fillRect(cx + sw / 2 + 12 * s, cy + 23 * s, 34 * s, 1.5 * s);
        if (extra) { spaced(x, `${5 * s}px`); x.font = `500 ${12 * s}px Oswald, sans-serif`; x.fillStyle = '#e0251c'; x.fillText(extra, cx, cy + 52 * s); }
        break; }
      case 'akunit': {
        spaced(x, `${2 * s}px`); x.font = `400 ${56 * s}px Michroma, "Arial Black", sans-serif`;
        x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = 10 * s;
        x.fillStyle = metalGrad(x, cy - 50 * s, cy, '#f5f5f5', '#8c8c8c'); x.fillText(artist, cx, cy);
        x.shadowBlur = 0; spaced(x, `${11 * s}px`); x.font = `500 ${20 * s}px Oswald, "Arial Narrow", sans-serif`; x.fillStyle = '#d4161a';
        if (title) x.fillText(title, cx, cy + 40 * s);
        spaced(x, `${6 * s}px`); x.font = `400 ${11 * s}px Oswald, sans-serif`; x.fillStyle = '#bdbdbd';
        x.fillText(`(${extra || 'ORIGINAL MIX'})`, cx, cy + 62 * s);
        break; }
      default: { // phaseforge
        x.font = `400 ${48 * s}px "Russo One", "Arial Black", sans-serif`; spaced(x, `${1 * s}px`);
        const parts = artist.includes('//') ? artist.split('//') : [artist, ''];
        const wa = x.measureText(parts[0]).width, ws = x.measureText('//').width, wb = x.measureText(parts[1]).width;
        let px0 = cx - (wa + ws + wb) / 2; x.textAlign = 'left';
        x.shadowColor = 'rgba(0,0,0,.8)'; x.shadowBlur = 8 * s;
        x.fillStyle = metalGrad(x, cy - 44 * s, cy, '#e6e3df', '#77726c'); x.fillText(parts[0], px0, cy); px0 += wa;
        if (parts[1]) {
          x.shadowColor = 'rgba(255,120,20,.95)'; x.shadowBlur = 16 * s; x.fillStyle = '#ff7a1a'; x.fillText('//', px0, cy); px0 += ws;
          x.shadowColor = 'rgba(0,0,0,.8)'; x.shadowBlur = 8 * s; x.fillStyle = metalGrad(x, cy - 44 * s, cy, '#e6e3df', '#77726c'); x.fillText(parts[1], px0, cy);
        }
        x.textAlign = 'center'; x.shadowBlur = 0; spaced(x, `${5 * s}px`);
        x.font = `500 ${13 * s}px "IBM Plex Mono", monospace`; x.fillStyle = '#d9c9b8';
        if (title) x.fillText(title, cx, cy + 34 * s);
        if (extra) { x.fillStyle = '#ff8a2a'; x.font = `500 ${11 * s}px "IBM Plex Mono", monospace`; x.fillText(extra, cx, cy + 56 * s); }
      }
    }
  }
  gl.bindTexture(gl.TEXTURE_2D, textTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tc);
  tc.width = tc.height = 1; // 2D-Puffer sofort wieder freigeben
}
['#artistIn', '#titleIn', '#extraIn'].forEach((s) => $(s).addEventListener('input', drawText));
['#showText', '#textPos'].forEach((s) => $(s).addEventListener('change', drawText));
if (document.fonts) {
  Promise.all(['700 40px Cinzel', 'italic 600 20px Barlow', '700 40px Oswald', '500 20px Oswald', '40px Michroma', '40px "Russo One"', '500 12px "IBM Plex Mono"']
    .map((f) => document.fonts.load(f).catch(() => {}))).then(drawText);
}

/* ---------- Format ---------- */
const RATIOS = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1], '4:5': [4, 5] };
function applyFormat() {
  const [a, b] = RATIOS[$('#format').value];
  const short = +$('#res').value;
  let w, h;
  if (a >= b) { h = short; w = Math.round((short * a) / b); } else { w = short; h = Math.round((short * b) / a); }
  canvas.width = w & ~1; canvas.height = h & ~1;
  gl.viewport(0, 0, canvas.width, canvas.height);
  $('#stageCap').textContent = `Vorschau · ${$('#format').value} · ${canvas.width} × ${canvas.height}`;
  drawText();
}
['#format', '#res'].forEach((s) => $(s).addEventListener('change', () => { if (!state.recording) applyFormat(); }));

/* ---------- Spektrum + Wellenform für die GPU ---------- */
let logIdx = null, timeBuf = null;
function updateAudioTex() {
  if (analyser) {
    if (!logIdx) {
      const n = analyser.frequencyBinCount, hz = actx.sampleRate / analyser.fftSize, lo = Math.max(1, 30 / hz), hi = Math.min(n - 1, 16000 / hz);
      logIdx = new Uint16Array(AUD_W + 1);
      for (let i = 0; i <= AUD_W; i++) logIdx[i] = Math.round(lo * Math.pow(hi / lo, i / AUD_W));
      timeBuf = new Uint8Array(analyser.fftSize);
    }
    for (let i = 0; i < AUD_W; i++) {
      let m = 0; for (let k = logIdx[i]; k <= Math.max(logIdx[i], logIdx[i + 1] - 1); k++) if (freq[k] > m) m = freq[k];
      audioBuf[i] = Math.min(255, m * (1 + i / AUD_W * 0.6));
    }
    analyser.getByteTimeDomainData(timeBuf);
    const step = timeBuf.length / AUD_W;
    for (let i = 0; i < AUD_W; i++) audioBuf[AUD_W + i] = timeBuf[(i * step) | 0];
  }
  gl.bindTexture(gl.TEXTURE_2D, audioTex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, AUD_W, 2, gl.RED, gl.UNSIGNED_BYTE, audioBuf);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
}

/* ---------- Render-Schleife ---------- */
let last = performance.now(), fpsAcc = 0, fpsN = 0, seekTick = 0;
function frame(nowMs) {
  const dt = Math.min(0.1, (nowMs - last) / 1000); last = nowMs;
  const now = nowMs / 1000;
  analyse(dt, now);
  updateAudioTex();

  const prog = programs[state.preset], u = prog.u, P = PRESETS[state.preset];
  gl.useProgram(prog.p);
  if (state.bgVideo && state.bgVideo.readyState >= 2) {
    gl.bindTexture(gl.TEXTURE_2D, bgTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, state.bgVideo);
  }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, bgTex);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textTex);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, audioTex);
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, logoTex);
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(u.uTex, 0); gl.uniform1i(u.uText, 1); gl.uniform1i(u.uAudio, 2); gl.uniform1i(u.uLogo, 3);
  gl.uniform2f(u.uRes, canvas.width, canvas.height);
  gl.uniform2f(u.uTexRes, state.texW, state.texH);
  gl.uniform3f(u.uAccent, P.accent[0], P.accent[1], P.accent[2]);
  gl.uniform1f(u.uTime, now % 3600);
  gl.uniform1f(u.uBass, state.bass); gl.uniform1f(u.uMid, state.mid); gl.uniform1f(u.uHigh, state.high);
  gl.uniform1f(u.uKick, state.kick); gl.uniform1f(u.uBeat, state.beats % 960);
  gl.uniform1f(u.uInt, +$('#intensity').value);
  gl.uniform1f(u.uGlitch, +$('#glitch').value);
  gl.uniform1f(u.uStrobe, +$('#strobe').value);
  gl.uniform1f(u.uHasTex, state.hasTex);
  gl.uniform1f(u.uHasText, $('#showText').checked ? 1 : 0);
  gl.uniform1f(u.uWave, fxOn.wave || 0); gl.uniform1f(u.uEq, fxOn.eq || 0); gl.uniform1f(u.uRing, fxOn.ring || 0);
  gl.uniform1f(u.uPart, fxOn.part || 0); gl.uniform1f(u.uScan, fxOn.scan || 0); gl.uniform1f(u.uGrain, fxOn.grain || 0);
  gl.uniform1f(u.uPulse, fxOn.pulse || 0);
  const tp = $('#showText').checked ? $('#textPos').value : 'aus';
  gl.uniform1f(u.uWaveY, tp === 'mitte' ? (fxOn.eq ? 0.8 : 0.22) : tp === 'unten' ? (fxOn.eq ? 0.6 : 0.5) : 0.5);
  gl.uniform1f(u.uHasLogo, state.hasLogo);
  if (state.hasLogo) {
    const lp = LOGO_POS[$('#logoPos').value] || LOGO_POS.mitte;
    gl.uniform2f(u.uLogoRes, state.logoW, state.logoH); gl.uniform2f(u.uLogoPos, lp[0], lp[1]);
    gl.uniform1f(u.uLogoSize, +$('#logoSize').value); gl.uniform1f(u.uLogoPulse, $('#logoPulse').checked ? 1 : 0);
    gl.uniform1f(u.uLogoKey, +$('#logoKey').value);
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 0.5) { $('#fpsLbl').textContent = `${Math.round(fpsN / fpsAcc)} fps`; fpsAcc = 0; fpsN = 0; }
  if (++seekTick % 10 === 0 && audio.duration && !liveSrc) {
    $('#seek').value = Math.round((audio.currentTime / audio.duration) * 1000);
    $('#timeLbl').textContent = fmt(audio.currentTime);
  }
  if (state.recording) checkRecEnd();
  requestAnimationFrame(frame);
}

/* ---------- Export ---------- */
let rec = null, recEndAt = Infinity, recStartWall = 0;
const MIMES = ['video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
const BITRATE = { 720: 8e6, 1080: 16e6, 1440: 26e6, 2160: 45e6 };

async function startRec() {
  if (!window.MediaRecorder) { setStatus('Aufnahme wird von diesem Browser nicht unterstützt. Bitte Chrome oder Edge nutzen.'); return; }
  ensureAudio(); await actx.resume();
  const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m));
  if (!mime) { setStatus('Kein passendes Videoformat gefunden.'); return; }
  const ext = mime.startsWith('video/mp4') ? 'mp4' : 'webm';
  const base = (($('#artistIn').value + ' - ' + ($('#titleIn').value || 'Visualizer')).replace(/[\\/:*?"<>|]+/g, '_')).trim();
  const fileName = `${base} [${$('#format').value.replace(':', 'x')}].${ext}`;

  let writable = null;
  if (window.showSaveFilePicker) {
    try {
      const h = await showSaveFilePicker({ suggestedName: fileName, types: [{ description: 'Video', accept: { [mime.split(';')[0]]: ['.' + ext] } }] });
      writable = await h.createWritable();
    } catch (err) { if (err.name === 'AbortError') return; }
  }

  applyFormat();
  const fps = +$('#fps').value;
  const vTrack = canvas.captureStream(fps).getVideoTracks()[0];
  const stream = new MediaStream([vTrack, ...recDest.stream.getAudioTracks()]);
  rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: BITRATE[$('#res').value], audioBitsPerSecond: 320000 });
  let chain = Promise.resolve(); const chunks = [];
  rec.ondataavailable = (ev) => {
    if (!ev.data.size) return;
    if (writable) chain = chain.then(() => writable.write(ev.data)); // direkt auf die Platte
    else chunks.push(ev.data);
  };
  rec.onstop = async () => {
    vTrack.stop();
    await chain;
    if (writable) { await writable.close(); setStatus(`Fertig gespeichert: ${fileName}`); }
    else {
      const url = URL.createObjectURL(new Blob(chunks, { type: mime.split(';')[0] }));
      const a = document.createElement('a'); a.href = url; a.download = fileName; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setStatus(`Fertig: ${fileName} (Download)`);
    }
    rec = null;
  };

  state.recording = true;
  const btn = $('#recBtn'); btn.classList.add('recording'); btn.textContent = '■ Aufnahme stoppen';
  ['#format', '#res', '#fps'].forEach((s) => { $(s).disabled = true; });

  const len = +$('#lenSec').value;
  if (!liveSrc) {
    audio.pause();
    audio.currentTime = Math.max(0, +$('#startAt').value || 0);
    await new Promise((r) => (audio.seeking ? audio.addEventListener('seeked', r, { once: true }) : r()));
    if (state.bgVideo) state.bgVideo.currentTime = 0;
    recEndAt = len > 0 ? audio.currentTime + len : Infinity;
    rec.start(1000);
    await audio.play();
  } else {
    recStartWall = performance.now() / 1000;
    recEndAt = len > 0 ? len : Infinity;
    rec.start(1000);
  }
  setStatus(`Aufnahme läuft (${mime.split(';')[0]}, ${canvas.width}×${canvas.height}, ${fps} fps${writable ? ', schreibt direkt auf die Platte' : ''}). Tab bitte im Vordergrund lassen.`);
}

function checkRecEnd() {
  if (liveSrc) { if (performance.now() / 1000 - recStartWall >= recEndAt) stopRec(); }
  else if (audio.currentTime >= recEndAt) stopRec();
}

function stopRec() {
  if (!state.recording) return;
  state.recording = false;
  if (!liveSrc) audio.pause();
  if (rec && rec.state !== 'inactive') rec.stop();
  const btn = $('#recBtn'); btn.classList.remove('recording'); btn.textContent = '● Video aufnehmen';
  ['#format', '#res', '#fps'].forEach((s) => { $(s).disabled = false; });
  setStatus('Speichere …');
}
$('#recBtn').addEventListener('click', () => (state.recording ? stopRec() : startRec()));

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.recording) setStatus('⚠ Tab war im Hintergrund. Dort pausiert der Browser das Rendern, das Video kann ruckeln.');
});

$('#fsBtn').addEventListener('click', () => { if (canvas.requestFullscreen) canvas.requestFullscreen(); });

gl.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setStatus('Grafikkontext verloren. Bitte Seite neu laden.'); });

/* ---------- Start ---------- */
let framed = false; try { framed = window.top !== window.self; } catch { framed = true; }
if (framed) {
  document.querySelector('.back').hidden = true;
  setStatus('Vorschau-Modus: Hier sind Export, Live-Eingang und Vollbild ggf. gesperrt. Für alles bitte die Web-App direkt im Browser öffnen.');
}
applyPreset('andykay', true);
applyFormat();
requestAnimationFrame(frame);
takeKiClip();
