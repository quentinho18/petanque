// Règles, physique, geste et caméra.
{
const $ = id => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random());
let graine = 0; // à distance : même hasard sur les deux téléphones pour un même lancer
const hz = () => { if (!graine) return Math.random(); graine = graine + 0x6D2B79F5 | 0 || 1; let t = Math.imul(graine ^ graine >>> 15, 1 | graine); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hzg = () => Math.sqrt(-2 * Math.log(1 - hz())) * Math.cos(6.2832 * hz()), hzr = (a, b) => a + (b - a) * hz();
const G = 9.81, ROLL = 1.9, STEP = 1 / 240;            // gravité, freinage du gravier
const KNOCK = { give: 1.15, seuil: .55, max: 1.2, colle: 2.3, roll: 6, tir: 3.3, pousse: .02 }; // cochonnet touché : élan transmis, vitesse sous laquelle il ne bouge pas (m/s), vitesse maximale, la même s'il est collé à la boule tirée, freinage, freinage après un vrai tir, part de vitesse perdue par la boule à chaque pas où elle le pousse (240 pas par seconde)
const ANGLE = { point: 50 * Math.PI / 180, tir: 7 * Math.PI / 180 }; // cloche / tendu
const TIR = { carreau: .16, palet: .3, lynx: 1.15, high: .47, retro: .5 }; // tolérance autour du tir parfait (en diamètres de boule), bonus de Lucette, hauteur idéale du choc, élan gardé grâce à l'effet rétro
const DMIN = 3, DMAX = 12;                             // portée du geste le plus doux / le plus fort
const LEVELS = [{ pl: .95, pa: .05, tl: .55, ta: .026, tir: .25 }, { pl: .45, pa: .024, tl: .26, ta: .0125, tir: .55 }, { pl: .2, pa: .011, tl: .13, ta: .0062, tir: .85 }];
const PER = { 1: 3, 2: 3, 3: 2 };                      // boules par joueur en tête-à-tête, doublette, triplette
const crew = (n, p, t) => n === 1 ? 'm' : [0, 1, 2].slice(0, n).map(i => i === p ? 'p' : i === t ? 't' : 'm').join(''); // rôles de notre équipe, le joueur en premier

let store = {}; try { store = JSON.parse(localStorage.getItem('petanque') || '{}'); } catch (e) {}
const opt = Object.assign({ lvl: 1, to: 13, fmt: 1, pt: 1, ti: 0, wi: [3, 4], vs: [1, 0, 2], me: ME, duo: 0, n1: '', n2: '', d1: null, d2: null, wd: [], vd: [], ter: 0, col: 1, own: 0, aid: 1, sens: 1, sound: true, seen: false }, store.opt);
const keep = () => { try { localStorage.setItem('petanque', JSON.stringify({ opt, game: saved })); } catch (e) {} };
let saved = store.game || null;

// ---------- État ----------
let run = 0, screen = 'home', phase = 'idle', mode = null /* 'point' ou 'tir', à choisir avant chaque lancer */, near = false;
let game = null, jack = null, balls = [], shot = null, target = null, waiters = [], clock = 0, slow = 0, keyAim = 0, charge = -1, tossing = false, pass = null, fast = false, actor = null;

// ---------- Rendu ----------
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true }); }
catch (e) { $('load').firstChild.textContent = 'Ce jeu a besoin de la 3D (WebGL), qui est désactivée dans ce navigateur.'; throw e; }
renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const JACK = { min: 6, max: 10, side: 1.5 }; // zone valable du cochonnet, en mètres
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, .05, 200);
scene.add(camera);
const MAT = [makeBoule(0), makeBoule(1), makeBoule(2)], worlds = [];
let noir = 1; // l'équipe qui joue les boules noires ; l'autre a les argentées
const matOf = (team, sign) => team < 0 ? jackMat : team !== noir ? MAT[0] : sign ? MAT[2] : MAT[1], teinte = t => t === noir ? 'noire' : 'argentée';
const estQ = n => /^quentin(ho)?$/i.test((n || '').trim()), signe = t => t === noir && (game.duo ? estQ(game.nm[t]) : t === 0 && game.me === ME); // ses boules noires portent son surnom, seulement quand c'est lui qui les lance (jamais l'ordinateur)
function couleurs() { // contre l'ordinateur ou côte à côte : le réglage. À distance, la même règle sur les deux téléphones : Quentin a les noires, sinon c'est l'invité
  noir = game.net ? +!(estQ(game.nm[0]) && !estQ(game.nm[1])) : opt.col ? 0 : 1; $('lme').classList.toggle('o', !noir); $('lop').classList.toggle('o', !!noir);
}
let world = null;
function setTerrain(i) { // 0 : le jardin, 1 : la place ; chaque décor est construit à sa première utilisation
  FIELD.x = i ? 2 : 1.5; JACK.side = FIELD.x - .5; $('where').textContent = i ? 'sur la place du village' : 'dans le jardin'; if (world && worlds[i] === world) return;
  if (world) world.g.visible = world.stand.visible = false; if (!worlds[i]) { const g = new THREE.Group(); worlds[i] = Object.assign((i ? buildScene : buildGarden)(g), { g, env: [] }); scene.add(g, worlds[i].stand); }
  world = worlds[i]; world.g.visible = world.stand.visible = true; scene.fog = world.g.fog; if (typeof dust !== 'undefined') dust.forEach(d => d.material.color.set(i ? 0xffffff : 0xdcd8d4)); setSide(0);
}
const sideOf = () => game.train ? 0 : (game.mene - 1) % 2; // on change de sens à chaque mène
function setSide(f) { // 1 : on joue depuis l'autre bout. Le décor fait demi-tour autour du milieu du terrain ; le jeu, lui, ne change pas de repère
  world.side = f; world.g.rotation.y = f ? Math.PI : 0; world.g.position.z = f ? FIELD.near + FIELD.far : 0; if (world.front) { world.front.visible = !f; world.back.visible = !!f; }
  if (!world.env[f]) { // reflets des boules, une fois par décor et par sens
    const rt = new THREE.WebGLCubeRenderTarget(128, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cc = new THREE.CubeCamera(.1, 150, rt); cc.position.set(0, .7, -6); scene.add(cc); cc.update(renderer, scene); scene.remove(cc); world.env[f] = rt.texture; }
  MAT.forEach(m => { m.envMap = world.env[f]; m.needsUpdate = true; });
}
const jackMat = new THREE.MeshStandardMaterial({ color: C(0xff5a1f), roughness: .5, emissive: C(0xff3a00), emissiveIntensity: .25 });
const sphere = new THREE.SphereGeometry(1, 40, 28);

const hand = new THREE.Group(), grip = makeHand(), held = new THREE.Mesh(sphere, MAT[0]); held.scale.setScalar(BR); held.rotation.set(-.25, -Math.PI / 2 + .1, 0);
hand.add(grip, held); camera.add(hand); hand.visible = false;
const people = {}; // personnages 3D, fabriqués à la demande
function person(id) {
  if (people[id]) return people[id];
  const p = makePerson({ ...CHARS[id].look, arm: false }), b = new THREE.Mesh(sphere, MAT[1]); b.scale.setScalar(BR); b.castShadow = true; b.position.set(.02, -.655, -.02); p.arm.add(b); p.ball = b; p.visible = false; scene.add(p); return people[id] = p;
}
function portrait(id) { // photo de la fiche : rendu à part, puis copié dans une image
  const w = 360, h = 420, rt = new THREE.WebGLRenderTarget(w, h); rt.texture.encoding = THREE.sRGBEncoding;
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(25, w / h, .1, 10), p = person(id), k = CHARS[id].look.tall || 1, key = new THREE.DirectionalLight(C(0xfff0d8), 1.05), rim = new THREE.DirectionalLight(C(0xbfe0ff), .5);
  key.position.set(1.4, 2.6, -2.4); key.target.position.set(0, 1.5, 0); rim.position.set(-2, 2, 1.5); s.add(new THREE.HemisphereLight(0xffffff, C(0xd9b58a), .62), key, key.target, rim, p);
  p.visible = true; p.position.set(0, 0, 0); p.arm.rotation.x = 0; cam.position.set(.32, 1.66 * k, -1.32); cam.lookAt(0, 1.555 * k, 0);
  const px = new Uint8Array(w * h * 4), c = document.createElement('canvas'); c.width = w; c.height = h;
  renderer.shadowMap.enabled = false; renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(s, cam); renderer.readRenderTargetPixels(rt, 0, 0, w, h, px); renderer.setRenderTarget(null); renderer.shadowMap.enabled = true; rt.dispose();
  p.visible = false; scene.add(p);
  const g = c.getContext('2d'), im = g.createImageData(w, h); for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); g.putImageData(im, 0, 0); return c.toDataURL();
}

// Poussière et impacts
const soft = (c) => canvasTex(64, 64, g => { const q = g.createRadialGradient(32, 32, 2, 32, 32, 31); q.addColorStop(0, c + 'ff'); q.addColorStop(.5, c + '70'); q.addColorStop(1, c + '00'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); });
const dustT = soft('#e6cfa4'), dust = Array.from({ length: 36 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustT, transparent: true, depthWrite: false, opacity: 0 })); s.life = 0; s.v = V(0, 0, 0); s.visible = false; scene.add(s); return s; });
const dentT = soft('#7a5a36'), dents = Array.from({ length: 14 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: dentT, transparent: true, depthWrite: false, opacity: .55 })); m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 2; scene.add(m); return m; });
let di = 0, de = 0;
function puff(x, z, power) {
  for (let i = 0; i < Math.min(9, 2 + power * 1.6); i++) { const s = dust[di++ % dust.length], a = rnd(6.28); s.position.set(x, .03, z); s.v.set(Math.cos(a) * rnd(.1, .5), rnd(.2, .8), Math.sin(a) * rnd(.1, .5) - .2).multiplyScalar(.4 + power * .14); s.life = 1; s.size = .08 + power * .025; s.visible = true; }
  if (power > 1.4) { const m = dents[de++ % dents.length]; m.position.set(x, .006 + de % 14 * .0002, z); m.scale.set(.1 + power * .012, .16 + power * .03, 1); m.visible = true; }
}

// ---------- Son ----------
let ac = null, noise, rollG;
function audio() {
  if (ac || !opt.sound) return ac && ac.resume();
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const loop = (type, f, q, g) => { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const v = ac.createGain(); v.gain.value = g; s.connect(b).connect(v).connect(ac.destination); s.start(); return v; };
  rollG = loop('lowpass', 420, .6, 0);
  const cig = loop('bandpass', 4700, 7, .007), lfo = ac.createOscillator(), lg = ac.createGain(); lfo.type = 'square'; lfo.frequency.value = 11; lg.gain.value = .006; lfo.connect(lg).connect(cig.gain); lfo.start();
}
const ear = z => 1 / (1 + Math.abs(z) * .1);
// Cochonnet (bois) : [fréquence, volume, durée] de chaque résonance + un coup sourd + un claquement bref
const WOOD = { tones: [[690, .5, .038], [1380, .26, .022]], body: [280, .3, .028], snap: [1700, .35, .008] };
const pcm = t => new Int16Array(Uint8Array.from(atob(t), c => c.charCodeAt(0)).buffer), REAL = pcm(CHOC); // le vrai choc, voir son.js
let mine = null; try { const b = localStorage.getItem('petanque-son'); if (b) mine = pcm(b); } catch (e) {} // son du joueur, 44,1 kHz mono
function trim(buf) { // isole le choc le plus fort de l'enregistrement et le ramène à une demi-seconde
  const sr = buf.sampleRate, n = buf.length, x = new Float32Array(n); for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i]; }
  let pk = 0, at = 0; for (let i = 0; i < n; i++) if (Math.abs(x[i]) > pk) { pk = Math.abs(x[i]); at = i; } if (pk < .001) return null;
  let a = at; const w = Math.floor(sr * .002); for (let back = 0; back < 15 && a > w; back++) { let m = 0; for (let i = a - w; i < a; i++) m = Math.max(m, Math.abs(x[i])); if (m < pk * .08) break; a -= w; }
  const len = Math.floor(44100 * .5), out = new Int16Array(len), k = sr / 44100; for (let i = 0; i < len; i++) { const q = a + i * k, j = Math.floor(q), v = j + 1 < n ? x[j] + (x[j + 1] - x[j]) * (q - j) : 0; out[i] = v / pk * 32000 * Math.min(1, i / 20) * (i > len * .4 ? ((len - i) / (len * .6)) ** 2 : 1); }
  return out;
}
let steel = null, steelOf = null;
function ringSteel(p, vol) { // choc fort : brillant ; choc doux : plus mat ; la hauteur varie un peu à chaque fois
  const src = opt.own && mine || REAL; if (steelOf !== src) { steel = ac.createBuffer(1, src.length, 44100); steel.getChannelData(0).set(Float32Array.from(src, v => v / 32768)); steelOf = src; }
  const s = ac.createBufferSource(), lp = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = steel; s.playbackRate.value = rnd(.95, 1.05); lp.type = 'lowpass'; lp.Q.value = .3; lp.frequency.value = 3800 + 9000 * clamp(p / 5, 0, 1); g.gain.value = vol; s.connect(lp).connect(g).connect(ac.destination); s.start();
}
function knock(ctx, out, buf, S, vol, t) {
  const lp = ctx.createBiquadFilter(), g0 = ctx.createGain(), k = rnd(.95, 1.05); lp.type = 'lowpass'; lp.frequency.value = 4800; g0.gain.value = vol; lp.connect(g0).connect(out);
  const env = (v, len) => { const g = ctx.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .0012); g.gain.exponentialRampToValueAtTime(.0001, t + len * 2.2); g.connect(lp); return g; };
  for (const [f, v, len] of S.tones) { const o = ctx.createOscillator(); o.frequency.setValueAtTime(f * k * 1.06, t); o.frequency.exponentialRampToValueAtTime(f * k, t + .015); o.connect(env(v, len)); o.start(t); o.stop(t + len * 2.4); }
  { const [f, v, len] = S.body, o = ctx.createOscillator(); o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f * .7, t + len); o.connect(env(v, len)); o.start(t); o.stop(t + len * 2.4); }
  { const [f, v, len] = S.snap, n = ctx.createBufferSource(), b = ctx.createBiquadFilter(); n.buffer = buf; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = .8; n.connect(b).connect(env(v, len)); n.start(t, rnd(1)); n.stop(t + len * 2.4); }
}
function clack(p, z, wood) { if (!ac || !opt.sound || p < .12) return; const v = Math.pow(clamp(p / 7, .03, 1), .6) * ear(z); wood ? knock(ac, ac.destination, noise, WOOD, .5 * v, ac.currentTime) : ringSteel(p, .8 * v); }
function hit(f, vol, len, z) { if (!ac || !opt.sound) return; const t = ac.currentTime, s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; b.type = 'lowpass'; b.frequency.value = f; g.gain.setValueAtTime(vol * ear(z), t); g.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(b).connect(g).connect(ac.destination); s.start(t, rnd(1)); s.stop(t + len); }

// ---------- Physique ----------
function mk(team, x, z, r = BR, sign = false) {
  const m = new THREE.Mesh(sphere, matOf(team, sign)); m.scale.setScalar(r); m.castShadow = true; m.rotation.set(rnd(6), rnd(6), 0); scene.add(m);
  return { team, sign, r, m: team < 0 ? .07 : .7, p: V(x, r, z), v: V(0, 0, 0), air: false, on: false, dead: false, mesh: m, spin: 0 };
}
const drop = b => scene.remove(b.mesh);
const all = () => jack ? [jack, ...balls] : balls;
function move(b, dt, ideal) {
  const { p, v } = b;
  if (b.guide) { const k = 6.5, dx = b.guide.x - p.x, dz = b.guide.z - p.z; v.x = dx * k; v.z = dz * k; if (Math.hypot(dx, dz) < .004) { v.x = v.z = 0; if (!b.air) { b.guide = null; b.on = false; } } }
  if (b.air) {
    v.y -= G * dt; p.addScaledVector(v, dt);
    if (p.y < b.r && v.y < 0) {
      const imp = -v.y, sp = Math.hypot(v.x, v.z); p.y = b.r; v.y = imp * .27; b.land = b.land || { x: p.x, z: p.z };
      if (!b.guide) { const f = imp > 1 ? (b.mode === 'tir' ? .7 : .58) : .92; v.x *= f; v.z *= f; }
      if (v.y < .35) { v.y = 0; b.air = false; }
      if (!ideal) { if (imp > 1 && sp > .5 && !b.guide) { const a = hzg() * .012, x = v.x; v.x = x * Math.cos(a) - v.z * Math.sin(a); v.z = x * Math.sin(a) + v.z * Math.cos(a); const s = 1 + hzg() * .015; v.x *= s; v.z *= s; } if (imp > .7) { puff(p.x, p.z, imp); hit(260, Math.min(.9, imp * .16), .13, p.z); } }
    }
  } else if (!b.guide) {
    const s = Math.hypot(v.x, v.z), n = s - (b.knocked && !b.noye ? b.tire ? KNOCK.tir : KNOCK.roll : ROLL) * dt;
    if (n <= .01) { v.set(0, 0, 0); b.on = false; return; }
    v.x *= n / s; v.z *= n / s; p.x += v.x * dt; p.z += v.z * dt;
  } else { p.x += v.x * dt; p.z += v.z * dt; }
}
function solve(D, h, md, ang = ANGLE[md]) { // vitesse horizontale pour que la boule s'arrête (pointer) ou arrive (tirer) à D mètres
  const t = Math.tan(ang);
  if (md === 'tir') return Math.sqrt(G * D * D / (2 * (h - BR * 1.15 + D * t)));
  let a = .5, b = 9;
  for (let i = 0; i < 18; i++) { const v = (a + b) / 2, s = { p: V(0, h, 0), v: V(v, v * t, 0), r: BR, air: true, on: true, mode: md }; for (let k = 0; s.on && k < 3000; k++) move(s, STEP, true); s.p.x < D ? a = v : b = v; }
  return (a + b) / 2;
}
function launch(b, from, yaw, D, md, ang = ANGLE[md]) { // yaw : 0 = droit devant, positif = à droite
  const vx = solve(D, from.y, md, ang); b.p.copy(from); b.v.set(Math.sin(yaw) * vx, vx * Math.tan(ang), -Math.cos(yaw) * vx);
  b.mode = md; b.air = b.on = true; b.land = b.hit = null; b.spin = -9; hit(900, .12, .12, 0);
}
function touch(a, b) {
  const n = b.p.clone().sub(a.p), d = n.length(), R = a.r + b.r; if (d >= R || d < 1e-6) return; n.divideScalar(d);
  const rel = a.v.clone().sub(b.v).dot(n);
  const o = (R - d) / (a.m + b.m); a.p.addScaledVector(n, -o * b.m); b.p.addScaledVector(n, o * a.m); for (const q of [a, b]) if (!q.air) q.p.y = q.r; /* posée : elle reste au sol */
  for (const q of [a, b]) if (q.p.y < q.r) q.p.y = q.r;
  { const j = a.team < 0 ? a : b.team < 0 ? b : null, q = j === a ? b : a; if (j) { // boule tombée sur le cochonnet : il glisse sur le côté au lieu de rester dessous
    const dy = q.p.y - j.p.y, need = Math.sqrt(Math.max(0, R * R - dy * dy)), dx = j.p.x - q.p.x, dz = j.p.z - q.p.z, h = Math.hypot(dx, dz); if (h < need) { const ux = h > 1e-4 ? dx / h : 1, uz = h > 1e-4 ? dz / h : 0; j.p.x = q.p.x + ux * need; j.p.z = q.p.z + uz * need; } } }
  if (rel <= 0) return; let retro = null;
  if (!(clock - (a.rang || -1) < .07 && clock - (b.rang || -1) < .07)) { clack(rel, a.p.z, a.team < 0 || b.team < 0); a.rang = b.rang = clock; } // un seul son par choc, pas un grésillement
  for (const [s, t] of [[a, b], [b, a]]) if (s === shot && s.mode === 'tir' && t.team >= 0 && !s.hit && !t.on) {
    const vh = Math.hypot(s.v.x, s.v.z), ux = s.v.x / vh, uz = s.v.z / vh, dx = t.p.x - s.p.x, dz = t.p.z - s.p.z;
    const side = (ux * dz - uz * dx) / (2 * BR), off = Math.abs(side); // décalage latéral : 0 = plein fer, 1 = effleurée
    const high = (s.p.y - t.p.y) / (2 * BR) - TIR.high, q0 = Math.hypot(side, high * .8), tol = s.lynx ? TIR.lynx : 1; // q0 : écart au tir parfait, en largeur et en hauteur
    const fer = !s.land, near = fer || Math.hypot(s.land.x - t.p.x, s.land.z - t.p.z) < .2; // carreau : plein fer obligatoire ; palet : un rebond juste devant passe
    const jd0 = jack && !jack.dead ? Math.hypot(jack.p.x - t.p.x, jack.p.z - t.p.z) - BR - JR : 9; s.hit = { colle: clamp(1 - (jd0 - .01) / .03, 0, 1), t, q: q0, fer, x: t.p.x, z: t.p.z, kind: fer && q0 < TIR.carreau * tol ? 'carreau' : near && (fer ? q0 : off + .12) < TIR.palet * tol ? 'palet' : 'touche' };
    slow = .55; puff(t.p.x, t.p.z, 5);
    if (jack && !jack.dead && s.hit.kind !== 'touche') { // boule collée au cochonnet et bien tirée de face : le choc passe à travers, le cochonnet part loin, sans sortir à chaque fois
      const jx = jack.p.x - t.p.x, jz = jack.p.z - t.p.z, jd = Math.hypot(jx, jz), gap = jd - BR - JR, face = (jx * ux + jz * uz) / jd, near = clamp(1 - (gap - .02) / .05, 0, 1);
      if (near > 0 && face > .85) drive(jack, jx + ux * jd, jz + uz * jd, face * near * (s.hit.kind === 'carreau' ? 5 : 4.2));
      else if (s.hit.colle > 0 && face > .3) drive(jack, jx + ux * jd * .5, jz + uz * jd * .5, face * (face - .3) / .6 * s.hit.colle * 3.6); // de biais : une part du choc seulement
    }
    if (s.hit.kind !== 'touche') {
      // La boule frappée part, la tireuse prend sa place (carreau) ou s'arrête tout près (palet)
      const a0 = side * .75, c = Math.cos(a0), q = Math.sin(a0), sp = vh * (s.hit.kind === 'carreau' ? .42 : .36);
      t.v.set((ux * c - uz * q) * sp, .9, (uz * c + ux * q) * sp); t.air = t.on = true; t.spin = 6;
      const go = s.hit.kind === 'carreau' ? q0 / (TIR.carreau * tol) * hzr(.08, .2) : hzr(.25, .75), l = -Math.sign(side || 1) * (s.hit.kind === 'carreau' ? 0 : hzr(.05, .3));
      s.guide = { x: t.p.x + ux * go - uz * l, z: t.p.z + uz * go + ux * l };
      s.v.set(0, .95, 0); s.air = s.on = true; s.spin = -16; return;
    }
    retro = s;
  }
  const sj = shot && shot.mode === 'tir' && !shot.hit && (a === shot && b === jack || b === shot && a === jack) ? shot : null;
  if (sj) { // plein fer sur le cochonnet : il sort. Tir raté sur une boule : même effet, mais il faut tomber bien dessus
    const [wide, bounce] = sj.vise ? [.6, .11] : [.42, .05];
    const vh = Math.hypot(sj.v.x, sj.v.z), ux = sj.v.x / vh, uz = sj.v.z / vh, dx = jack.p.x - sj.p.x, dz = jack.p.z - sj.p.z, side = (ux * dz - uz * dx) / (BR + JR), first = !sj.jk; sj.jk = true;
    if (first && Math.abs(side) < wide && ux * dx + uz * dz > 0 && (!sj.land || Math.hypot(sj.land.x - jack.p.x, sj.land.z - jack.p.z) < bounce)) { // plein fer : noyé
      const a0 = side * .7, c = Math.cos(a0), q = Math.sin(a0); drive(jack, ux * c - uz * q, uz * c + ux * q, Math.max(7.5, vh * .95), true); slow = .55; puff(jack.p.x, jack.p.z, 5); sj.v.x *= .55; sj.v.z *= .55; return;
    }
  }
  const jk = a.team < 0 ? a : b.team < 0 ? b : null, was = jk && Math.hypot(jk.v.x, jk.v.z), q = jk === a ? b : a, v0 = jk && jk.v.clone(), q0 = jk && q.v.clone();
  const j = rel * (jk ? KNOCK.give : 1.82) / (1 / a.m + 1 / b.m);
  a.v.addScaledVector(n, -j / a.m); b.v.addScaledVector(n, j / b.m); if (retro) retro.v.multiplyScalar(TIR.retro);
  for (const q of [a, b]) { q.on = true; if (q.guide && !(q.hit && (q.hit.t === a || q.hit.t === b))) q.guide = null; if (!q.air && q.v.y < 0) q.v.y *= -.2; if (q.v.y > .3) q.air = true; else if (!q.air) q.v.y = 0; }
  if (jk) { // le cochonnet est dix fois plus léger : il s'écarte, freiné par le gravier, et la boule garde presque sa route
    const colle = shot && shot.hit && shot.hit.t === q && jk.p.distanceTo(q.p) < BR + JR + .03 ? shot.hit.colle : 0, top = lerp(KNOCK.max, KNOCK.colle, colle); // collé à une boule qu'on vient de tirer : il prend une vraie part du choc
    const v = Math.hypot(jk.v.x, jk.v.z), lim = Math.max(was, v < KNOCK.seuil ? 0 : top * Math.tanh((v - KNOCK.seuil) / top)); if (colle > .5 && lim > 1) jk.tire = true; jk.knocked = true;
    if (v > lim) { jk.v.x *= lim / v || 0; jk.v.z *= lim / v || 0; } jk.v.y = Math.min(jk.v.y, lim < .3 ? 0 : .5); if (!lim && !was) { jk.air = false; jk.on = false; jk.v.set(0, 0, 0); jk.p.y = jk.r; }
    const e = jk.m / q.m, keep = q.air ? 1 : 1 - KNOCK.pousse * Math.abs(n.x * q0.x + n.z * q0.z) / (Math.hypot(q0.x, q0.z) || 1); // la boule ne perd que l'élan vraiment donné au cochonnet, et un peu de vitesse tant qu'elle le pousse
    q.v.x = (q0.x - (jk.v.x - v0.x) * e) * keep; q.v.z = (q0.z - (jk.v.z - v0.z) * e) * keep;
  }
}
function drive(jk, dx, dz, sp, noye) { // élan donné au cochonnet par un vrai tir : noye = plein fer, il file hors du terrain
  const d = Math.hypot(dx, dz) || 1; if (Math.hypot(jk.v.x, jk.v.z) > sp) return; jk.v.set(dx / d * sp, noye ? .9 : .5, dz / d * sp); jk.air = jk.on = jk.knocked = true; jk.noye = jk.noye || !!noye; jk.tire = true; jk.spin = 0;
}
const QX = new THREE.Quaternion(), AX = V(1, 0, 0);
function physics(dt) {
  const L = all();
  for (const b of L) if (b.on && !b.dead) {
    move(b, dt);
    if (Math.abs(b.p.x) > FIELD.x - b.r + .03 || b.p.z < FIELD.far + b.r || b.p.z > FIELD.near && !b.air) { // sort du terrain
      if (b.p.y < .2) hit(500, .5, .1, b.p.z); b.dead = true; b.fade = 1; b.guide = null;
      if (Math.abs(b.p.x) > FIELD.x - b.r) b.v.x *= -.2; else b.v.z *= -.2;
    }
  } else if (b.dead && b.fade > 0) { b.fade -= dt * 1.3; b.v.y -= G * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < b.r) { b.p.y = b.r; b.v.multiplyScalar(.98); b.v.y = 0; } b.mesh.scale.setScalar(b.r * clamp(b.fade * 3, 0, 1) || 1e-4); if (b.fade <= 0) { b.mesh.visible = false; b.on = b.air = false; } }
  const B = balls, hot = (a, b) => (a.on || b.on) && !a.dead && !b.dead;
  for (let i = 0; i < B.length; i++) for (let k = i + 1; k < B.length; k++) if (hot(B[i], B[k])) touch(B[i], B[k]);
  if (jack) for (const b of B) if (hot(jack, b)) touch(jack, b); // le cochonnet en dernier : il reçoit dans le même pas le choc passé à la boule qui le touche
  if (jack && !jack.dead && balls.some(b => b.on)) pinch();
}
function pinch() { // cochonnet vraiment coincé, une boule de chaque côté : le choc passe à travers lui, de la boule qui arrive à celle qui attend derrière
  const over = q => { const dx = jack.p.x - q.p.x, dz = jack.p.z - q.p.z, dy = jack.p.y - q.p.y, R = q.r + jack.r, need = Math.sqrt(Math.max(0, R * R - dy * dy)), h = Math.hypot(dx, dz) || 1e-6; return { q, x: dx / h, z: dz / h, o: need - h }; };
  const speed = q => Math.hypot(q.v.x, q.v.z), L = balls.filter(q => !q.dead && !q.air).map(over).filter(c => c.o > -1e-3).sort((a, b) => a.q.on - b.q.on || speed(a.q) - speed(b.q));
  for (const { q } of L) {
    const c = over(q), w = L.find(d => d.q !== q && d.x * c.x + d.z * c.z < -.35); if (c.o <= 2e-4) continue; // w : la boule d'en face
    if (!w || !q.on) { jack.p.x += c.x * c.o; jack.p.z += c.z * c.o; continue; } // rien derrière : le cochonnet est poussé, la boule garde sa vitesse
    q.p.x -= c.x * c.o; q.p.z -= c.z * c.o; const v = (q.v.x - w.q.v.x) * c.x + (q.v.z - w.q.v.z) * c.z; if (v <= 0) continue;
    const g = v > .3 ? .8 : 0, t = v > .3 ? .75 : 0; q.v.x -= c.x * v * (g || 1); q.v.z -= c.z * v * (g || 1); if (t) { w.q.v.x += c.x * v * t; w.q.v.z += c.z * v * t; w.q.on = true; }
  }
}
function spinMesh(b, dt) {
  const s = Math.hypot(b.v.x, b.v.z);
  if (b.air || b.guide || Math.abs(b.spin) > .5 && !b.on) { QX.setFromAxisAngle(AX, -b.spin * dt); b.mesh.quaternion.premultiply(QX); b.spin *= Math.exp(-dt * (b.air ? .2 : 2.4)); }
  else if (s > .01) { QX.setFromAxisAngle(V(b.v.z / s, 0, -b.v.x / s), s * dt / b.r); b.mesh.quaternion.premultiply(QX); b.spin = 0; }
  if (b.q && b.q.distanceToSquared(b.p) < .01) b.mesh.position.lerpVectors(b.q, b.p, clamp(acc / STEP, 0, 1)); else b.mesh.position.copy(b.p); // entre deux calculs : mouvement fluide même au ralenti
}
const still = () => all().every(b => !b.on && !b.air && !(b.fade > 0));

// ---------- Déroulement ----------
const until = cond => new Promise(res => waiters.push({ cond, res }));
const wait = s => { const t = clock + s; return until(() => clock >= t); };
const dist = b => Math.hypot(b.p.x - jack.p.x, b.p.z - jack.p.z);
const live = t => balls.filter(b => !b.dead && (t === undefined || b.team === t)).sort((a, b) => dist(a) - dist(b));
const holder = () => { const l = live(); return l.length ? l[0].team : null; };
const fmt = d => { const c = Math.max(0, Math.round((d - BR - JR) * 100)); return c < 100 ? c + '\u00a0cm' : (c / 100).toFixed(2).replace('.', ',') + '\u00a0m'; };
const say = async (t, s = '', big) => { const e = $('say'); e.firstElementChild.textContent = t; e.lastElementChild.textContent = s; e.lastElementChild.hidden = !s; e.className = big ? 'on big' : 'on'; };
const hush = () => { $('say').className = ''; };
const status = t => { $('status').textContent = t; $('status').className = !t.includes('\n') ? '' : $('foot').hidden ? 'low' : 'deux'; $('status').hidden = !t; };
let TM = 0; // camp du joueur qui tient le téléphone : toujours 0 contre l'ordinateur, 0 ou 1 quand on joue à deux
const castOf = (team, i) => game.cast[team][i], nameOf = (team, i) => game.duo && !i ? game.nm[team] : CHARS[castOf(team, i)].name;
const deNom = n => (/^[OAEIUÉÈÊH]/i.test(n) ? 'd’' : 'de ') + n, camp = t => game.fmt > 1 ? 'l’équipe ' + deNom(game.nm[t]) : game.nm[t], Camp = t => camp(t).replace(/^l’/, 'L’'); // à deux : le nom de chaque camp
const meOf = t => t ? game.me2 : game.me, stOf = t => t ? game.st2 : game.st;
const lineup = (n, wi, vs) => [[null, ...wi.slice(0, n - 1)], vs.slice(0, n)]; // [notre équipe (le joueur en premier), l'équipe adverse]
const chief = () => nameOf(1, 0), them = () => game.fmt > 1 ? 'l’équipe ' + (/^[OAEIUÉ]/.test(chief()) ? 'd’' : 'de ') + chief() : chief();
const has = t => game.duo ? Camp(t) + ' a' : game.fmt > 1 ? (t ? 'Ils ont' : 'Nous avons') : t ? chief() + ' a' : 'Vous avez';
const deal = () => { const n = game.train ? 1 : PER[game.fmt]; game.hand = [0, 1].map(t => Array(game.fmt).fill(game.train && t ? 0 : n)); count(); };
const roleOf = i => game.role[i] || 'm';
const count = () => { game.left = game.hand.map(h => h.reduce((a, b) => a + b, 0)); };

function clear() { run++; waiters = []; all().forEach(drop); balls = []; jack = shot = target = null; graine = 0; dents.forEach(d => d.visible = false); Object.values(people).forEach(r => r.visible = false); hand.visible = false; near = false; slow = 0; hush(); charge = -1; drag = null; tossing = fast = false; pass = null; cut(); $('mates').hidden = $('keep').hidden = $('noyer').hidden = $('tour').hidden = true; if (coin) coin.visible = false; phase = 'idle'; }
function hudScore() {
  giftUI();
  $('sme').textContent = game.train ? game.st.carreau : game.s[0]; $('sop').textContent = game.train ? game.st.palet : game.s[1];
  $('score').classList.toggle('duo', !!game.duo); $('score').firstElementChild.textContent = game.duo ? game.nm[0] : game.train ? 'Carreaux' : game.fmt > 1 ? 'Nous' : 'Vous'; $('oname').textContent = game.duo ? game.nm[1] : game.train ? 'Palets' : game.fmt > 1 ? 'Eux' : chief();
  [['lme', 0], ['lop', 1]].forEach(([id, t]) => { $(id).hidden = !!game.train; $(id).innerHTML = game.hand[t].map((n, k) => Array.from({ length: PER[game.fmt] }, (_, i) => `<u class="${i < n ? '' : 'off'}${game.fmt > 1 && (!t || game.duo) && !k ? ' me' : ''}"></u>`).join('')).join(''); }); // cerclées de jaune : les vôtres
}
const snapBall = b => ({ t: b.team, q: +!!b.sign, x: +b.p.x.toFixed(4), z: +b.p.z.toFixed(4), d: b.dead });
function save() { // instantané entre deux lancers
  if (!game || game.train) return;
  saved = { ...game, s: [...game.s], left: [...game.left], hand: game.hand.map(h => [...h]), st: { ...game.st }, st2: { ...game.st2 }, jack: jack && !jack.dead ? snapBall(jack) : null, balls: balls.map(snapBall) }; keep();
}
function show(name) {
  if (name === 'home' && world && world.side) setSide(0); screen = name; $('cards').hidden = true; $('home').hidden = name !== 'home'; $('end').hidden = name !== 'end'; $('hud').hidden = name !== 'play'; if (name === 'home') { panel('main'); $('resume').hidden = !saved; $('play').className = saved ? 'alt' : 'go'; $('play').textContent = saved ? 'Nouvelle partie' : 'Jouer'; } }

function start(train, from) {
  clear(); TM = 0; setTerrain(opt.ter); show('play'); $('status').hidden = $('foot').hidden = $('gauge').hidden = $('hint').hidden = $('mark').hidden = true; $('last').hidden = true;
  if (from) { opt.lvl = from.lvl; opt.to = from.to; opt.fmt = from.fmt || 1; opt.duo = from.net ? 2 : from.duo ? 1 : 0; game = { ...from, fmt: opt.fmt, role: from.role || crew(opt.fmt, 1, 0), cast: from.cast || lineup(opt.fmt, [3, 4], [0, 1, 2].map(k => (from.lvl + k) % 3)), luck: { ...from.luck }, s: [...from.s], hand: (from.hand || from.left.map(n => [n])).map(h => [...h]), st: { ...from.st }, st2: { ...(from.st2 || from.st) }, turn: null }; count(); delete game.jack; delete game.balls; couleurs(); if (from.jack) { const lim = x => clamp(x, .1 - FIELD.x, FIELD.x - .1); jack = mk(-1, lim(from.jack.x), from.jack.z, JR); balls = from.balls.map(q => { const b = mk(q.t, lim(q.x), q.z, BR, !!q.q); if (q.d) { b.dead = true; b.fade = 0; b.mesh.visible = false; } spinMesh(b, 0); return b; }); spinMesh(jack, 0); } }
  else game = { train, lvl: opt.lvl, to: opt.to, fmt: train ? 1 : opt.fmt, role: crew(train ? 1 : opt.fmt, opt.pt, opt.ti), cast: lineup(train ? 1 : opt.fmt, opt.wi, opt.vs), luck: {}, me: opt.me, s: [0, 0], first: train ? 0 : +(Math.random() < .5), toss: !train, last: null, mene: 1, st: { carreau: 0, palet: 0, tir: 0 } };
  if (!from && !train && opt.duo === 1) { const c = [opt.d1, opt.d2]; Object.assign(game, { duo: true, nm: c.map((_, t) => duoName(t)), me: c[0], me2: c[1], turn: null, role: ['m', 'm', 'm'], cast: [[null, ...opt.wd.slice(0, opt.fmt - 1)], [null, ...opt.vd.slice(0, opt.fmt - 1)]], st2: { carreau: 0, palet: 0, tir: 0 } }); }
  couleurs(); if (!from) deal(); setSide(sideOf()); hudScore(); (train ? training() : match(!!from && !!jack)).catch(e => console.error(e));
}

// ---------- Pièce : qui commence ----------
let coin = null, coinN = 1;
function makeCoin() { // une face argentée et une noire, chacune pour l'équipe qui joue ces boules
  const face = (k, a, b, ink) => {
    const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'), g = x.createLinearGradient(90, 40, 420, 480); g.addColorStop(0, a); g.addColorStop(.5, b); g.addColorStop(1, a); x.fillStyle = g; x.fillRect(0, 0, 512, 512);
    x.strokeStyle = ink; x.fillStyle = ink; x.lineWidth = 9; x.beginPath(); x.arc(256, 256, 226, 0, 7); x.stroke(); for (let i = 0; i < 48; i++) { const w = i * Math.PI / 24; x.beginPath(); x.arc(256 + Math.cos(w) * 207, 256 + Math.sin(w) * 207, 4.5, 0, 7); x.fill(); }
    x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.font = '400 66px "Bowlby One", Figtree, sans-serif'; x.fillText('ÉQUIPE', 256, 186); x.font = '400 230px "Bowlby One", Figtree, sans-serif'; x.fillText(k, 256, 392);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; const m = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: C(0xffffff), emissiveIntensity: .42, metalness: .25, roughness: .4 })); return m;
  };
  const g = new THREE.Group(), ton = t => t === noir ? ['#4a4f5a', '#17191e', '#ffffff'] : ['#f3f6fa', '#c3ccd8', '#174f9c'], a = face('1', ...ton(0)), b = face('2', ...ton(1)), e = new THREE.Mesh(new THREE.CylinderGeometry(1.03, 1.03, .13, 64, 1), new THREE.MeshStandardMaterial({ color: C(0xd9a63a), emissive: C(0x7a5510), emissiveIntensity: .5, metalness: .5, roughness: .35 }));
  e.rotation.x = Math.PI / 2; a.position.z = .068; b.position.z = -.068; b.rotation.x = Math.PI; g.add(e, a, b); g.visible = false; camera.add(g); return g;
}
function ting(f, vol, len) { if (!ac || !opt.sound) return; const t = ac.currentTime; for (const [k, v] of [[1, 1], [2.76, .45], [5.4, .2]]) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f * k; g.gain.setValueAtTime(vol * v, t); g.gain.exponentialRampToValueAtTime(.0001, t + len / k ** .4); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len); } }
async function coinToss() { // le sort est déjà tiré (game.first) ; la pièce monte, tourne, retombe et le montre
  const w = game.first, solo = !game.duo, team = game.fmt > 1; if (coin && coinN !== noir) { camera.remove(coin); coin = null; } coinN = noir; coin = coin || makeCoin(); look('player'); const v = goal(); cam.p.copy(v.p); cam.l.copy(v.l); cam.f = v.f; cam.ty = v.ty;
  status(solo ? team ? `Équipe 1 : la vôtre\nÉquipe 2 : celle ${deNom(chief())}` : `Équipe 1 : vous\nÉquipe 2 : ${chief()}` : `Équipe 1 : ${game.nm[0]}\nÉquipe 2 : ${game.nm[1]}`); await wait(.7);
  const t0 = clock, T = 2.3, turns = 2 * Math.PI * 7 + (w ? Math.PI : 0), D = 1.3; ting(2100, .09, .9); coin.visible = true;
  const rad = .15 * H * Math.min(1, camera.aspect * 1.7), mid = Math.min(H - rad - 8, Math.max(H * .55, (H <= 560 ? H * .14 : Math.max(H * .27, 206)) + 96 + rad)), low = 1 - 2 * mid / H; // sous le texte du résultat, quelle que soit la taille de l'écran
  await until(() => {
    const k = clamp((clock - t0) / T, 0, 1), s = Math.tan(cam.f * Math.PI / 360) * D, z = Math.min(1, camera.aspect * 1.7), up = k < .72 ? lerp(-1.3 - low, 0, k / .72) + Math.sin(Math.min(1, k / .72) * Math.PI) * (.92 - low) : 0, b = clamp((k - .72) / .28, 0, 1); // monte du bas de l'écran, retombe au milieu, finit de tourner
    coin.position.set(0, (up + low) * s, -D); coin.scale.setScalar(s * z * lerp(.2, .3, clamp(k / .8, 0, 1)) * (1 + Math.sin(b * Math.PI) * .06)); coin.rotation.set(turns * (1 - (1 - k) ** 2.2), 0, Math.sin(k * 9) * .12 * (1 - k)); return k >= 1;
  });
  ting(1500, .07, 1.1); say(`Équipe ${w + 1}`, solo ? w ? `${team ? 'L’équipe ' + deNom(chief()) : chief()} commence` : team ? 'Votre équipe commence' : 'Vous commencez' : `${Camp(w)} commence`);
  await wait(2); hush(); status(''); coin.visible = false; fast = false; game.toss = false;
}
const tirage = (n, old) => { // à distance : les deux téléphones calculent le même tirage, à partir de l'heure de création donnée par le relais
  const i = net.d && net.d.i; if (!i || !(i.v > 1)) return old; let h = i.t % 4294967296 ^ Math.imul(n + 1, 0x9e3779b1); h = Math.imul(h ^ h >>> 16, 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); return (h ^ h >>> 16) & 1;
};

async function throwJack(who) { // celui qui a gagné la mène précédente lance le cochonnet, et recommence s'il est mal placé
  for (;;) {
    if (jack) drop(jack); jack = null;
    if (game.net) await netJack(who); else if (who === 0 || game.duo) { await handover(who); await myJack(); } else await theirJack();
    const d = jack.dead ? 0 : Math.hypot(jack.p.x, jack.p.z), bad = jack.dead ? 'Hors du terrain' : d < JACK.min ? 'Trop court' : d > JACK.max ? 'Trop long' : Math.abs(jack.p.x) > JACK.side ? 'Trop près du bord' : '';
    if (!bad) { say(`${d.toFixed(1).replace('.', ',')} m`, 'Cochonnet bien placé'); await wait(1.2); hush(); return; }
    say(bad, game.net && who !== game.net.me ? `${game.nm[who]} relance` : who && !game.duo ? `${chief()} relance` : 'Relancez, entre 6 et 10 m'); await wait(1.6); hush();
  }
}
function inHand(m, team, sign) { m.material = matOf(team, sign); m.scale.setScalar(team < 0 ? JR : BR); }
// ---------- À distance ----------
let net = null; // le salon ouvert, s'il y en a un
const leave = () => { if (net) { net.close(); net = null; } $('lien').hidden = true; };
const faceOf = t => { const n = game.nm[t].toLowerCase(), i = CHARS.findIndex(c => c.name.toLowerCase() === n); return i >= 0 ? i : [...n].reduce((a, c) => a + c.charCodeAt(0), t) % 7; }; // silhouette de l'autre joueur : le personnage du même prénom, sinon un joueur du village
const netGame = (nm, to, me, n = 0, first = 0) => ({ train: false, duo: true, net: { code: net.code, me }, nm, me: null, me2: null, n, start: first, toss: true, turn: null, lvl: opt.lvl, to, fmt: 1, role: ['m'], cast: [[null], [null]], luck: {}, s: [0, 0], first, last: null, mene: 1, hand: [[3], [3]], left: [3, 3], st: { carreau: 0, palet: 0, tir: 0 }, st2: { carreau: 0, palet: 0, tir: 0 } });
const pack = () => ({ j: jack && !jack.dead ? [jack.p.x, jack.p.z] : 0, b: balls.map(b => [b.p.x, b.p.z, b.dead ? 1 : 0]) });
function unpack(q) { // position officielle, la même sur les deux téléphones
  const at = (b, x, z, dead) => { b.v.set(0, 0, 0); b.air = b.on = false; b.guide = null; b.fade = 0; b.dead = !!dead; if (!dead) { b.p.set(x, b.r, z); b.mesh.visible = true; b.mesh.scale.setScalar(b.r); } else b.mesh.visible = false; b.q = null; spinMesh(b, 0); };
  if (jack) at(jack, q.j ? q.j[0] : jack.p.x, q.j ? q.j[1] : jack.p.z, !q.j); q.b.forEach((a, i) => balls[i] && at(balls[i], ...a));
}
async function settle() { // le tireur annonce l'arrivée ; l'autre l'attend, et l'annonce lui-même si le tireur a disparu
  graine = 0; const n = game.n, t0 = performance.now(), S = net; let sent = false; if (TM === game.net.me) { sent = true; S.send('r', n, pack()); }
  await until(() => { if (S.get('r', n)) return true; const w = performance.now() - t0; if (!sent && w > 9000) { sent = true; S.send('r', n, pack()); } if (w > 1500) status(S.up ? 'On attend le relais…' : 'Connexion perdue, on réessaie…'); return false; });
  status(''); unpack(S.get('r', n));
}
const later = n => !!net.get('r', n) && !!net.get('e', n + 1); // en retard sur l'autre téléphone : on accélère
async function distant(who, forJack) { // attendre puis rejouer le lancer reçu ; renvoie null si le joueur garde ses points
  const n = game.n; phase = 'idle'; TM = who; hand.visible = false; $('foot').hidden = $('gauge').hidden = $('hint').hidden = true; look('player'); let was = '';
  await until(() => { const t = net.get('e', n) ? '' : !net.up ? 'Connexion perdue, on réessaie…' : net.away() ? `${game.nm[who]} n’est plus là.\nLa partie reprendra à son retour.` : `Au tour de ${game.nm[who]}…`; if (t !== was) status(was = t); return !!net.get('e', n); });
  near = false; const e = net.get('e', n); if (e.k === 'x') { say(`${game.nm[who]} garde ses points`); await wait(1.4); hush(); return null; }
  const k = e.m === 'tir', t = e.t < 0 ? jack : balls[e.t] || jack; if (later(n)) fast = true; await swing(who, 0, e.m, forJack ? `${game.nm[who]} lance le cochonnet` : `${game.nm[who]} ${k ? 'tire' : 'pointe'}`, forJack); if (later(n)) fast = true;
  const win = !forJack && decisive(who, e.m, t), b = forJack ? jack = mk(-1, 0, 0, JR) : mk(who, 0, 0, BR, signe(who)); if (!forJack) balls.push(b); shot = b;
  launch(b, V(...e.f), 0, 6, e.m); b.v.fromArray(e.v); b.lynx = false; b.vise = !!e.c; b.end = { x: e.a[0], z: e.a[1] }; graine = e.s;
  if (!forJack) { game.hand[who][0]--; count(); if (k) stOf(who).tir++; hudScore(); } look('watch'); follow(); if (win) filmer(b, t); return b;
}
function sendShot(b, t) { // mon lancer part en même temps que ma boule
  graine = 1 + (Math.random() * 2e9 | 0); net.send('e', game.n, { k: 'b', m: b.mode, f: b.p.toArray(), v: b.v.toArray(), a: [b.end.x, b.end.z], c: b.vise ? 1 : 0, t: balls.indexOf(t), s: graine });
}
async function netTurn(who) { // renvoie vrai si le joueur garde ses points
  const mine = who === game.net.me && !net.get('e', game.n);
  if (mine) { TM = who; if (game.turn !== who) { say('À vous !'); wait(1).then(hush); } game.turn = who; const ask = await myThrow(); if (ask) { net.send('e', game.n++, { k: 'x' }); return true; } }
  else { game.turn = who; const b = await distant(who); if (!b) { game.n++; return true; } await after(b, who, 1); actor.visible = fast = false; }
  game.n++;
}
async function netJack(who) {
  if (who === game.net.me && !net.get('e', game.n)) { TM = who; game.turn = who; await myJack(); } else { game.turn = who; await distant(who, true); const t = clock; await until(() => still() && clock > t + 1); await settle(); actor.visible = fast = false; shot = null; phase = 'idle'; }
  game.n++;
}
async function online(from, code, me) { // rouvrir le salon avant de reprendre une partie enregistrée
  leave(); net = new Salon(code, me); net.open(); const S = net, t0 = performance.now(); $('lien').hidden = false; $('lient').textContent = 'Connexion à la partie…';
  await new Promise(res => { const k = setInterval(() => { if (net !== S) return clearInterval(k); if (S.d || S.shutdown) { clearInterval(k); res(); } else if (performance.now() - t0 > 5000) $('lient').textContent = 'Pas de connexion pour le moment. On réessaie…'; }, 100); });
  if (S.shutdown) { $('lient').textContent = 'Cette partie est terminée ou a été effacée.'; saved = null; keep(); net.close(); net = null; return; }
  $('lien').hidden = true; start(false, from);
}
function again() { // revanche : le premier qui appuie prévient l'autre ; on relance la pièce
  $('again').disabled = true; $('again').textContent = 'On attend…'; net.send('e', game.n, { k: 'n' });
}
async function rematch() { const g = game, S = net; $('again').disabled = false; await until(() => { if (S.shutdown) { $('again').hidden = true; return false; } return !!S.get('e', g.n); }); start(false, netGame(g.nm, g.to, g.net.me, g.n + 1, tirage(g.n + 1, 1 - g.start))); }

async function handover(t) { // à deux : on se passe le téléphone, et on regarde le jeu avant de se dire prêt
  if (!game.duo || game.turn === t) { TM = t; return; }
  game.turn = TM = t; phase = 'idle'; $('foot').hidden = $('gauge').hidden = $('hint').hidden = true; hand.visible = false; status('');
  $('tour').querySelector('h2').textContent = `À vous,\n${game.nm[t]}`; const h = jack ? holder() : null, n = game.left[t];
  $('tour').querySelector('p').textContent = !jack ? 'Vous lancez le cochonnet.' : (h === null ? 'Aucune boule en jeu.' : `${has(h)} le point, à ${fmt(dist(live()[0]))}.`) + ` ${game.fmt > 1 ? 'Votre équipe a encore' : 'Il vous reste'} ${n} boule${n > 1 ? 's' : ''} ${teinte(t)}${n > 1 ? 's' : ''}.`;
  let ok = false; $('ready').onclick = () => { audio(); ok = true; }; near = !!jack && balls.some(b => !b.dead); if (!near) look(jack ? 'player' : 'feet'); $('tour').hidden = false; await until(() => ok); $('tour').hidden = true; near = false;
}
async function myJack() {
  look('player'); await until(() => Math.abs(cam.p.z) < .4);
  tossing = true; phase = 'aim'; inHand(held, -1); held.position.y = (JR - BR) * .9; hand.visible = held.visible = true; handT = 0; handGo = -1; keyAim = 0;
  $('gauge').hidden = false; $('last').hidden = true; $('fill').style.height = 0; $('hint').hidden = opt.seen;
  $('goal').className = 'zone'; $('goal').style.bottom = gaugeAt(JACK.min) * 100 + '%'; $('goal').style.height = (gaugeAt(JACK.max) - gaugeAt(JACK.min)) * 100 + '%'; $('goal').dataset.t = '6 à 10 m';
  status('Lancez le cochonnet'); await until(() => phase === 'fly'); const t = clock; await until(() => still() && clock > t + .5);
  if (game.net) await settle(); tossing = false; phase = 'idle'; shot = null;
}
async function theirJack() {
  const from = await swing(1, 0, 'point', `${chief()} lance le cochonnet`, true), x = rnd(-.7, .7) * JACK.side, d = rnd(6.6, 9);
  jack = mk(-1, 0, 0, JR); shot = jack; jack.end = { x, z: -d }; launch(jack, from, Math.atan2(x - from.x, d + from.z), Math.hypot(x - from.x, d + from.z), 'point'); look('watch'); follow();
  const t = clock; await until(() => still() && clock > t + 1); actor.visible = fast = false; shot = null; phase = 'idle';
}
function ground() { // qui marquerait, et combien, si la mène s'arrêtait maintenant
  const w = jack && !jack.dead ? holder() : null; if (w === null) return { w: null, pts: 0 };
  const o = live(1 - w)[0], lim = o ? dist(o) : 1e9; return { w, pts: live(w).filter(b => dist(b) < lim).length };
}
const sealed = () => { const { w, pts } = ground(); return w !== null && game.left[1 - w] === 0 && game.s[w] + pts >= game.to; }; // l'autre camp n'a plus de boule et le compte y est
async function match(resumed) {
  if (game.net && !resumed) save();
  if (game.toss && !resumed) await coinToss();
  while (Math.max(...game.s) < game.to) {
    if (!resumed) {
      balls.forEach(drop); balls = []; if (jack) drop(jack); jack = null; dents.forEach(d => d.visible = false); deal(); game.last = null; game.vide = false; hudScore(); $('foot').hidden = true;
      const turn = sideOf() !== world.side; if (turn) { $('fade').className = 'on'; await wait(.4); setSide(sideOf()); }
      status(`Mène ${game.mene}${turn ? ', on change de sens' : ''}`); look('feet'); $('fade').className = ''; if (turn || cam.p.z > .6) { const g = goal(); cam.p.copy(g.p); cam.l.copy(g.l); cam.f = g.f; } await wait(1.3);
      await throwJack(game.first); look('player');
    }
    resumed = false;
    while (game.left[0] + game.left[1] > 0 && !jack.dead && !sealed()) {
      save();
      const h = holder(); // plus aucune boule en jeu : l'équipe dont le lancer vient de vider le terrain rejoue, puis on alterne ; si la première boule de la mène sort, c'est à l'adversaire
      let who = h === null ? (game.last === null ? game.first : game.vide ? game.last : 1 - game.last) : game.left[1 - h] ? 1 - h : h;
      if (!game.left[who]) who = 1 - who;
      if (game.net) { if (await netTurn(who)) break; }
      else if (who === 0 || game.duo) { await handover(who); const ask = await myThrow(); if (ask && ask.keep) break; if (ask) await aiThrow(who, ask); } // lancer soi-même ou désigner un partenaire
      else await aiThrow(1);
      game.last = who; game.vide = h !== null && holder() === null;
    }
    let { w, pts } = ground(); const early = sealed() && game.left[0] + game.left[1] > 0;
    if (jack.dead) { w = game.left[0] && !game.left[1] ? 0 : game.left[1] && !game.left[0] ? 1 : null; pts = w === null ? 0 : game.left[w]; }
    status(''); if (!jack.dead) { near = true; await wait(.9); }
    if (w !== null) { game.s[w] = Math.min(game.to, game.s[w] + pts); game.first = w; }
    hudScore(); const p = pts + (pts > 1 ? ' points' : ' point');
    say(!pts ? 'Mène nulle' : game.duo ? `${p} pour ${camp(w)}` : w ? `${p} pour ${game.fmt > 1 ? 'eux' : chief()}` : `+${p} !`, jack.dead ? 'Cochonnet hors du terrain' : early ? 'Le compte est bon, partie terminée' : `Mène ${game.mene} terminée`, !w && pts > 0);
    game.mene++; deal(); const j = jack, bs = balls; jack = null; balls = []; save(); jack = j; balls = bs;
    await wait(3.2); hush(); near = false;
  }
  saved = null; keep(); const won = game.s[0] > game.s[1], [a, b] = game.s, f = Math.min(a, b) === 0;
  $('end').querySelector('h2').textContent = game.duo ? (f ? `${Camp(won ? 1 : 0)} est Fanny !` : `${Camp(won ? 0 : 1)} gagne !`) : won ? (f ? (game.fmt > 1 ? 'Ils sont Fanny !' : `${chief()} est Fanny !`) : 'Partie gagnée !') : f ? 'Fanny !' : 'Partie perdue';
  const shots = t => { const q = stOf(t); return `${game.nm[t]} : ${q.tir} tir${q.tir > 1 ? 's' : ''}, ${q.carreau} carreau${q.carreau > 1 ? 'x' : ''}, ${q.palet} palet${q.palet > 1 ? 's' : ''}.`; };
  $('end').querySelector('p').textContent = game.duo ? `${Math.max(a, b)} à ${Math.min(a, b)} pour ${camp(won ? 0 : 1)}.\n${shots(0)}\n${shots(1)}` : `${a} à ${b} contre ${them()}. ` + (game.st.tir ? `Vos tirs : ${game.st.tir}, dont ${game.st.carreau} carreau${game.st.carreau > 1 ? 'x' : ''} et ${game.st.palet} palet${game.st.palet > 1 ? 's' : ''}.` : 'Aucun tir tenté dans cette partie.');
  look('home'); $('again').textContent = 'Rejouer'; $('again').disabled = $('again').hidden = false; show('end'); if (game.net) rematch();
}
async function training() {
  for (;;) {
    all().forEach(drop); balls = []; dents.forEach(d => d.visible = false);
    jack = mk(-1, rnd(-1.1, 1.1), -rnd(6.2, 8.6), JR); const a = rnd(6.28), d = rnd(.25, .55);
    balls = [mk(1, jack.p.x + Math.cos(a) * d, jack.p.z + Math.sin(a) * d)]; all().forEach(b => spinMesh(b, 0));
    deal(); await myThrow();
  }
}

const foe = () => live(1 - TM)[0], menace = () => { const f = foe(); return !!f && holder() === 1 - TM && dist(f) < .5; }; // l'adversaire tient le point de près
async function myThrow() {
  look('player'); await until(() => cam.p.z < .4 && cam.p.z > -.4); // d'abord revenir dans le cercle
  const mine = game.hand[TM][0] > 0; pass = null; phase = mine ? 'aim' : 'order'; pick(); // sans boule en main, on désigne seulement un partenaire
  setMode(null); // rien n'est choisi d'avance : le joueur appuie sur Pointer ou Tirer avant chaque lancer
  inHand(held, TM, signe(TM)); $('foot').classList.toggle('noir', TM === noir); held.position.y = 0; hand.visible = held.visible = mine; handT = 0; handGo = mine ? -1 : 9;
  $('foot').hidden = $('gauge').hidden = !mine; $('hint').hidden = true; $('fill').style.height = 0; keyAim = 0; tell();
  const g = ground(); $('keep').hidden = game.train || g.w !== TM || game.left[1 - TM] > 0; $('keep').textContent = `Garder ${g.pts > 1 ? `les ${g.pts} points` : 'le point'}`; // plus de boule en face : on peut s'arrêter là
  let led = false; await until(() => { if (phase === 'aim') led = holder() === 1 - TM; return phase === 'fly' || pass; });
  if (pass) { drag = null; charge = -1; near = false; phase = 'idle'; $('foot').hidden = $('gauge').hidden = $('hint').hidden = $('mates').hidden = $('keep').hidden = $('noyer').hidden = true; return pass; }
  const b = shot, k = b.mode === 'tir'; await after(b, TM, true);
  game.mood = null; const me = meOf(TM); if (me !== null) game.luck[me] = k ? cleared(b, TM) : !b.dead && !jack.dead && (dist(b) < .35 || holder() === TM && led);
}
const noie = () => phase === 'order' && mode === 'tir' && !!jack && target === jack; // plus de boule en main, et consigne de noyer le cochonnet
function mates() { // pour chaque partenaire : pointer ou tirer, au choix, sans rapport avec le mode du joueur
  const el = $('mates'), on = (phase === 'aim' || phase === 'order') && !tossing && game.fmt > 1; el.hidden = !on; if (!on) return;
  const need = menace() ? 't' : 'p', out = [];
  game.hand[TM].forEach((n, i) => { if (i && n) for (const md of ['point', 'tir']) {
    const b = document.createElement('button'), s = document.createElement('small'), verb = md === 'tir' ? 'tire' : 'pointe';
    b.textContent = nameOf(TM, i); s.textContent = verb; b.append(s); b.id = `mate${i}${md}`; b.setAttribute('aria-label', `${nameOf(TM, i)} ${verb}`);
    b.disabled = md === 'tir' && !foe(); b.className = (noie() ? md === 'tir' : roleOf(i) === need && (md === 'tir') === (need === 't')) ? 'sug' : ''; // conseil : le spécialiste de la situation
    b.onclick = () => { audio(); if ((phase === 'aim' || phase === 'order') && !tossing) pass = { i, md, t: mode === 'tir' && target === jack || target && target.team === 1 - TM ? target : null }; }; out.push(b);
  } });
  el.replaceChildren(...out);
}
function tell() {
  giftUI(); if (phase !== 'aim' && phase !== 'order' || tossing) return;
  mates(); if (phase === 'order') { status(noie() ? 'Noyer le cochonnet :\nquel partenaire tire ?' : 'À quel partenaire de jouer ?'); return; }
  if (mode === 'tir') { status(target && target !== jack ? (target.team === 1 - TM ? `Visez la boule ${teinte(1 - TM)}` : 'Attention, boule de votre camp') + `, à ${(-target.p.z).toFixed(1).replace('.', ',')} m` : foe() ? `Visez le cochonnet, à ${(-jack.p.z).toFixed(1).replace('.', ',')} m` : 'Aucune boule à tirer, visez le cochonnet'); return; }
  const h = holder(), ask = mode ? '' : '\nPointer ou tirer ?'; status((h === null ? game.vide && game.last === TM ? 'Terrain vide, rejouez' : game.fmt > 1 ? 'À vous ou à un partenaire' : mode ? 'À vous de pointer' : 'À vous de jouer' : h ? (game.train ? `Boule ${teinte(1)} à ${fmt(dist(live()[0]))}` : `${has(1)} le point, à ${fmt(dist(live()[0]))}`) : `${has(0)} le point, à ${fmt(dist(live()[0]))}`) + ask);
}
function choose() { // geste sans avoir choisi : la boule reste en main et les deux boutons se signalent
  status('Choisissez d’abord :\nPointer ou Tirer'); const f = $('foot'); f.classList.remove('oubli'); void f.offsetWidth; f.classList.add('oubli');
}
function pick() { const l = jack ? foe() : null; target = l || jack; }
function setMode(m) {
  mode = m; $('point').setAttribute('aria-pressed', m === 'point'); $('tir').setAttribute('aria-pressed', m === 'tir'); $('foot').className = m ? '' : 'choix'; if (phase === 'aim') $('hint').hidden = opt.seen || !m;
  if (jack) { const t = aimAt(); $('goal').className = ''; $('goal').style.height = ''; $('goal').style.bottom = gaugeAt(Math.hypot(t.p.x, t.p.z)) * 100 + '%'; $('goal').dataset.t = t === jack ? 'Cochonnet' : 'Cible'; }
  tell();
}
const aimAt = () => !jack ? { p: V(0, 0, -8), r: JR } : mode === 'tir' && target ? target : jack; // repère de distance, jamais de direction
const gaugeAt = d => clamp((d - DMIN) / (DMAX - DMIN), 0, 1);

function shoot(power, X) { // power 0..1, un peu plus pour une cible au fond ; X : endroit visé par le doigt, en mètres à gauche (-) ou à droite (+), à la profondeur de la cible
  if (!tossing && !mode) return choose();
  const t = aimAt(), from = held.getWorldPosition(V(0, 0, 0)); from.y = clamp(from.y, .75, 1.35); from.x = clamp(from.x, -.2, .2); from.z = clamp(from.z, -1.3, -.6);
  const yaw = Math.atan2(X - from.x, from.z - t.p.z), Dt = Math.hypot(t.p.x - from.x, from.z - t.p.z), md = tossing ? 'point' : mode, G = tossing ? null : gift;
  let D = lerp(DMIN, DMAX, power) + from.z; if (!tossing) D = Dt + (D - Dt) * (opt.aid ? md === 'tir' ? .5 : .7 : 1) * (G ? G.f : 1); if (G && G.max) D = clamp(D, Dt - G.max, Dt + G.max); D = Math.max(1.6, D); // l'aide ne touche que la distance
  const win = !tossing && decisive(TM, md, t), b = tossing ? jack = mk(-1, 0, 0, JR) : mk(TM, 0, 0, BR, signe(TM)); if (!tossing) balls.push(b); shot = b; launch(b, from, yaw, D, md, G && G.hop ? G.hop < .24 ? 1.12 : .95 : undefined); b.lynx = !!(G && G.lynx); b.vise = !tossing && md === 'tir' && t === jack;
  b.end = { x: clamp(from.x + Math.sin(yaw) * D, -2, 2), z: clamp(from.z - Math.cos(yaw) * D, -12.4, -2) }; if (game.net) sendShot(b, t);
  $('last').hidden = false; $('last').style.bottom = $('fill').style.height = Math.min(1, power) * 100 + '%';
  held.visible = false; handGo = 0; if (!tossing) { game.hand[TM][0]--; count(); if (mode === 'tir') stOf(TM).tir++; hudScore(); }
  $('foot').hidden = $('hint').hidden = $('mates').hidden = $('keep').hidden = $('noyer').hidden = true; status(''); near = false; if (!opt.seen) { opt.seen = true; keep(); }
  look('follow'); phase = 'fly'; giftUI(); if (win) filmer(b, t);
}

async function swing(team, i, md, text, forJack) { // un joueur de l'ordinateur entre dans le cercle et balance le bras ; renvoie le point de lâcher
  phase = 'rival'; const who = actor = person(game.net ? faceOf(team) : castOf(team, i)); hand.visible = false; $('foot').hidden = $('gauge').hidden = true; inHand(who.ball, forJack ? -1 : team, !!game.net && signe(team));
  status(text + (opt.quick ? '' : '\nTouchez pour accélérer')); look('rival'); who.visible = who.ball.visible = true; who.arm.rotation.x = 0;
  const wall = world.front && world.side; // dans ce sens, le mur du jardin est à gauche : on arrive en le longeant
  const t0 = clock; await until(() => { const k = clamp((clock - t0) / 1, 0, 1), e = 1 - (1 - k) ** 3; who.position.set(lerp(wall ? -1.15 : -1.9, -.12, e), Math.abs(Math.sin(k * 9.4)) * .02 * (1 - k), wall ? lerp(1.3, .05, e) : .05); return k >= 1; });
  await wait(.35); const t1 = clock;
  await until(() => { const s = clock - t1; who.arm.rotation.x = s < .7 ? -1.05 * Math.sin(s / .7 * 1.571) : lerp(-1.05, 1.5, clamp((s - .7) / (md === 'tir' ? .22 : .34), 0, 1)); return who.arm.rotation.x > .95; });
  const from = who.ball.getWorldPosition(V(0, 0, 0)); who.ball.visible = false; status(''); return from;
}
function follow() { const t = clock, arm = actor.arm; until(() => { const s = clock - t; arm.rotation.x = s < .2 ? lerp(.95, 1.9, s / .2) : lerp(1.9, 0, clamp((s - .2) / .8, 0, 1)); return s > 1; }); }
function masked(t) { // écart avec la boule qui cache la cible, vue du cercle (0 : rien devant)
  const x0 = .09, dx = t.p.x - x0, dz = t.p.z, D = Math.hypot(dx, dz); let gap = 0;
  for (const q of all()) if (q !== t && !q.dead) { const a = ((q.p.x - x0) * dx + q.p.z * dz) / D, side = Math.abs((q.p.x - x0) * dz - q.p.z * dx) / D; if (side < (t.r + q.r) * .95 && a > .5 && D - a > .05 && D - a < 1) gap = gap ? Math.min(gap, D - a) : D - a; }
  return gap;
}
const tight = () => !game.train && Math.max(...game.s) >= Math.floor(game.to * .7) && Math.abs(game.s[0] - game.s[1]) <= 2; // fin de partie serrée : dès 9 points sur 13, ou 4 sur 7, avec 2 points d'écart au plus
// ---------- Boule de match : ralenti et caméra qui suit la boule ----------
let film = null; const calm = matchMedia('(prefers-reduced-motion:reduce)');
function decisive(team, md, t) { // ce lancer, s'il est réussi, donne-t-il la partie ? (il faut qu'en face il n'y ait plus de boule à jouer)
  if (game.train || game.left[1 - team] || !jack || jack.dead) return false; const foes = live(1 - team), need = game.to - game.s[team], near = l => { const lim = l.length ? dist(l[0]) : 1e9; return live(team).filter(b => dist(b) < lim).length; };
  if (md === 'tir' && t === jack) return game.left[team] - 1 >= need;
  const rest = foes.filter(b => b !== t);
  return (md === 'tir' ? near(rest) + (!rest.length || dist(t) < dist(rest[0]) ? 1 : 0) /* la boule tirée prend la place */ : holder() === team ? near(foes) + 1 : 1) >= need;
}
function filmer(b, t) { // t : cible du lancer
  if (calm.matches) return; const d = Math.hypot(t.p.x - b.p.x, t.p.z - b.p.z) || 1;
  film = { b, t, c: clock, real: 0, end: 0, ux: (t.p.x - b.p.x) / d, uz: (t.p.z - b.p.z) / d, tx: t.p.x, tz: t.p.z, fix: null, cut: view === 'watch' ? 1 : 0 }; // lancer d'un autre joueur : on passe directement derrière la boule, sans le traverser
  $('hud').classList.add('film'); fast = false;
}
function cut() { if (!film) return; film = null; $('hud').classList.remove('film'); }
function tempo(real) { // vitesse du temps pendant le film ; il s'arrête de lui-même après le choc ou quand la boule s'immobilise
  const { b } = film, gap = Math.hypot(b.p.x - film.tx, b.p.z - film.tz), v = Math.hypot(b.v.x, b.v.z); film.real += real;
  if (!film.end && (b.hit || b.jk)) film.end = 1.7; else if (!film.end && (b.dead || !b.on && !b.air)) film.end = .5; else if (!film.end && film.real > 9) film.end = .01;
  if (film.end) { film.end -= real; if (film.end <= 0) { cut(); return 1; } return .5; }
  if (clock - film.c < .12) return 1; return b.air && !b.land ? (b.mode === 'tir' ? gap < 1.3 ? .13 : .34 : gap < 1.5 ? .3 : .42) : v > 1.5 ? .4 : .5;
}
function filmCam() {
  const { ux, uz } = film, b = { p: film.b.mesh.position },  gap = (film.tx - b.p.x) * ux + (film.tz - b.p.z) * uz, lx = FIELD.x - .12;
  if (!film.fix && (gap < 1 || film.end)) film.fix = V(clamp(b.p.x - ux * .95 - uz * .5, -lx, lx), .42, b.p.z - uz * .95 + ux * .5); // tout près : la caméra s'arrête et regarde l'arrivée
  if (film.fix) return { p: film.fix, l: V((b.p.x + film.tx) / 2, .06, (b.p.z + film.tz) / 2), f: 34, ty: 0, r: 7 };
  return { p: V(clamp(b.p.x - ux * .95 - uz * .3, -lx, lx), Math.max(.3, b.p.y + .2), b.p.z - uz * .95 + ux * .3), l: V(b.p.x + ux * .8, b.p.y * .8, b.p.z + uz * .8), f: 44, ty: 0, r: 11 };
}
const cleared = (b, team) => !!b.hit && b.hit.t.team !== team && (b.hit.t.dead || Math.hypot(b.hit.t.p.x - b.hit.x, b.hit.t.p.z - b.hit.z) > .3); // tir réussi : la boule adverse est délogée
let gift = null; // atout du personnage incarné, s'il joue sur le prochain lancer
function myGift() { // mêmes conditions que edge() ; f : part de l'erreur de distance conservée. La direction reste toujours celle du doigt
  const me = meOf(TM), c = CHARS[me]; if (!c) return null;
  const tir = mode === 'tir', left = game.hand[TM][0], led = holder() === 1 - TM, real = !game.train, g = (f, t = `${c.atout} : plus précis`, o) => ({ f, t, ...o });
  if (c.key === 'premiere' && real && left === PER[game.fmt] || c.key === 'derniere' && real && left === 1) return g(.5);
  if (c.key === 'froid' && real && led) return g(.68);
  if (c.key === 'fonceur' && real && tir && led) return g(.75);
  if (c.key === 'confiance' && game.luck[me]) return g(.6);
  if (c.key === 'remonte' && real && game.s[TM] < game.s[1 - TM]) return g(.65);
  if (c.key === 'serre' && tight()) return g(.5);
  if (c.key === 'lynx' && tir) return g(1, 'Plein fer : carreaux plus faciles', { lynx: true });
  if (c.key === 'regulier') return g(1, 'Régulier : jamais très loin', { max: .8 });
  if (c.key === 'sautee' && tir && target && target !== jack) { const hop = masked(target); if (hop) return g(.5, 'À la sautée : par-dessus', { hop }); }
  if (c.key === 'fantasque') { const k = `${TM}/${game.mene}/${left}/${game.s}`; if (!game.mood || game.mood.k !== k) game.mood = { k, on: Math.random() < .5 }; return game.mood.on ? g(.45, 'Géniale : plus précise') : g(1.6, 'Distraite : moins précise'); }
  return null;
}
const drownUI = () => { const on = !tossing && !!jack && !!foe() && (phase === 'aim' && mode === 'tir' || phase === 'order' && !!game && game.fmt > 1); // sans boule en main, c'est une consigne pour les partenaires
  $('noyer').hidden = !on; if (on) $('noyer').textContent = target === jack ? 'Viser la boule' : 'Noyer le cochonnet'; };
const giftUI = () => { drownUI(); gift = phase === 'aim' && !tossing ? myGift() : null; $('serre').hidden = !gift; if (gift) $('serre').textContent = gift.t; };
function edge(team, i, k, t) { // imprécision du lancer (1 = moyenne, plus petit = plus précis) et atout utilisé
  const id = castOf(team, i), c = CHARS[id], left = game.hand[team][i], led = holder() === 1 - team; let m = 1.9 - .15 * (k ? c.tir : c.point), on = 1;
  if (c.key === 'premiere' && left === PER[game.fmt] || c.key === 'derniere' && left === 1) on = .5;
  if (c.key === 'froid' && led) on = .68;
  if (c.key === 'fonceur' && k && led) on = .75;
  if (c.key === 'confiance' && game.luck[id]) on = .6;
  if (c.key === 'remonte' && game.s[team] < game.s[1 - team]) on = .65;
  if (c.key === 'serre' && tight()) on = .5;
  const hop = c.key === 'sautee' && k ? masked(t) : 0; if (hop) on = .5;
  if (c.key === 'fantasque') on = Math.random() < .5 ? .45 : 1.6;
  const calm = c.key === 'regulier'; return { m: m * on, noise: () => calm ? clamp(gauss(), -1, 1) : gauss(), lynx: c.key === 'lynx' && !!k, hop, show: on < 1 || c.key === 'lynx' && k ? c.atout : on > 1 ? 'Distraite…' : '' };
}
async function aiThrow(team, ask) { // ask : consigne du joueur { i, md, t } ; sinon l'équipe choisit elle-même qui joue et comment
  const L = LEVELS[game.lvl], who = i => CHARS[castOf(team, i)], foe = live(1 - team)[0], can = game.hand[team].map((n, i) => i).filter(i => game.hand[team][i] > 0);
  let md = 'point', i;
  if (ask) ({ md, i } = ask);
  else { // le meilleur tireur disponible tire si l'adversaire tient le point de près ; sinon le meilleur pointeur joue
    const val = i => who(i).tir + (who(i).key === 'sautee' && foe && masked(foe) ? 4 : 0), s = [...can].sort((a, b) => val(b) - val(a))[0], wild = who(s).key === 'fonceur';
    if (foe && holder() === 1 - team && dist(foe) < (wild ? 1 : .42) && Math.random() < (wild ? .92 : Math.min(.95, L.tir * who(s).tir / 6.5))) { md = 'tir'; i = s; } else i = [...can].sort((a, b) => who(b).point - who(a).point)[0];
  }
  const k = md === 'tir' ? 1 : 0, t = k ? ask && ask.t && !ask.t.dead ? ask.t : foe || jack : jack, E = edge(team, i, k, t), held0 = holder();
  const from = await swing(team, i, md, `${nameOf(team, i)} ${k ? 'tire' : 'pointe'}${E.show ? '\n' + E.show : ''}`);
  const win = decisive(team, md, t), dx = t.p.x - from.x, dz = from.z - t.p.z, Dt = Math.hypot(dx, dz), b = mk(team, 0, 0); balls.push(b); shot = b; b.end = { x: t.p.x, z: t.p.z }; b.lynx = E.lynx; b.vise = !!k && !!ask && t === jack;
  launch(b, from, Math.atan2(dx, dz) + E.noise() * E.m * (k ? L.ta : L.pa), Math.max(2, Dt + E.m * E.noise() * (k ? L.tl : L.pl) + (E.hop ? .02 : k ? 0 : -.08)), md, E.hop ? (E.hop < .24 ? 1.12 : .95) : undefined); // à la sautée : en cloche, par-dessus la boule de devant
  game.hand[team][i]--; count(); hudScore(); look('watch'); follow(); if (win) filmer(b, t); await after(b, team, false); actor.visible = fast = false;
  game.luck[castOf(team, i)] = k ? cleared(b, team) : !b.dead && !jack.dead && (dist(b) < .35 || holder() === team && held0 === 1 - team);
}

async function after(b, team, me) { // attendre l'arrêt puis commenter le lancer
  const before = balls.length > 1 ? live().filter(q => q !== b)[0] : null, had = before ? before.team : null, t0 = clock, j0 = jack.p.clone(); let told = false;
  await until(() => {
    if (!told && b.hit && b.hit.kind !== 'touche' && clock > t0 + .1) { told = true; if (b.hit.t.team !== team) { say(b.hit.kind === 'carreau' ? 'Carreau !' : 'Palet !', '', true); if (me) { stOf(TM)[b.hit.kind]++; hudScore(); } } }
    return still() && clock > t0 + .5;
  });
  if (game.net) await settle();
  const h = b.hit;
  if (!jack.dead) {
    const now = holder(), d = b.dead ? 0 : dist(b);
    const sub = game.train ? (b.dead ? 'Hors du terrain' : `À ${fmt(d)} du cochonnet`) : now === null ? '' : `${has(now)} le point, à ${fmt(dist(live()[0]))}`;
    if (h && h.t.team === team) say(me === true ? 'Aïe, votre boule !' : game.duo ? 'Aïe, boule de son camp !' : team ? 'Oh, leur boule !' : 'Aïe, notre boule !', sub);
    else if (h && h.kind !== 'touche') say(h.kind === 'carreau' ? 'Carreau !' : 'Palet !', h.kind === 'carreau' ? 'La boule prend la place, plein fer' : sub, true);
    else if (h) say('Touché !', sub);
    else if (b.mode === 'tir' && jack.p.distanceTo(j0) > .01) say('Cochonnet touché', sub);
    else if (b.mode === 'tir') say('Trou !', 'La boule n’a rien touché');
    else if (b.dead) say('Hors du terrain', sub);
    else if (d < BR + JR + .03) say('Biberon !', 'Collée au cochonnet', true);
    else if (d < .3) say('Bien pointé !', sub);
    else if (now === team && had !== null && had !== team) say('Point repris', sub);
    else say(`À ${fmt(d)}`, game.train ? 'du cochonnet' : sub);
  }
  else { // cochonnet sorti : la mène s'arrête, avec les points des boules encore en main si une seule équipe en a
    const [n, e] = game.left, p = Math.max(n, e), pts = p + (p > 1 ? ' points' : ' point');
    say('Cochonnet noyé !', game.train ? '' : n && e ? 'Les deux équipes ont encore des boules : mène nulle' : n + e && game.duo ? `Encore ${p > 1 ? p + ' boules' : 'une boule'} en main : ${pts} pour ${camp(n ? 0 : 1)}` : n ? `Il ${game.fmt > 1 ? 'nous' : 'vous'} reste ${n > 1 ? n + ' boules' : 'une boule'} : ${pts} pour ${game.fmt > 1 ? 'nous' : 'vous'}` : e ? `Il leur reste ${e > 1 ? e + ' boules' : 'une boule'} : ${pts}` : 'Plus de boules en main : mène nulle', true); await wait(1.2);
  }
  cut(); await wait(h ? 2.1 : 1.6); hush(); shot = null; phase = 'idle';
}

// ---------- Caméra ----------
const cam = { p: V(0, 2.2, 3.4), l: V(0, 2.4, -12), f: 50, ty: 0 }; let view = 'home', vt = 0, baseF = 42;
const look = v => { view = v; vt = clock; };
function goal() {
  const j = jack ? jack.p : V(0, 0, -7), t = shot && shot.end && !(shot.team >= 0 && jack) ? V(shot.end.x, 0, shot.end.z) : aimAt().p, s = shot && !shot.dead ? shot.p : null, eye = mode === 'tir' ? 1.66 : 1.5;
  const c = shot && shot.team < 0 ? t : j, sx = .45 + (.45 - c.x) / (.05 - c.z) * 2.45, side = V(sx, 1.72, 2.5); // c : cochonnet, toujours au centre de l'image
  if (near && jack) return { p: V(j.x, 1.55, j.z + 1.75), l: V(j.x, 0, j.z - .1), f: baseF + 4, ty: 0, r: 4 };
  switch (view) {
    case 'home': return { p: V(Math.sin(clock * .12) * .35, 1.62, 1.2), l: V(Math.sin(clock * .12) * .8, 1.9, -12), f: baseF + 12, ty: 0, r: 2 };
    case 'feet': return { p: V(0, 1.6, .3), l: V(0, .1, -.75), f: baseF + 16, ty: 0, r: 4 };
    case 'player': { // la tête est tournée vers le cochonnet ; elle ne dévie que si la boule à tirer sort de l'image
      const d = Math.hypot(c.x, c.z), a0 = Math.atan2(c.x, -c.z), a = Math.atan2(t.x, -t.z) - a0, lim = Math.atan(Math.tan(baseF * Math.PI / 360) * camera.aspect) * .8, pan = a0 + Math.sign(a) * Math.max(0, Math.abs(a) - lim);
      return { p: V(0, eye, .05), l: V(Math.sin(pan) * d, 0, -Math.cos(pan) * d), f: baseF, ty: -.04, r: 5 };
    }
    case 'rival': return { p: side, l: V(c.x, .15, c.z), f: baseF + 3, ty: 0, r: 3.2 };
    case 'watch': case 'follow': { // la tête reste dans le cercle, le regard se resserre sur l'arrivée
      const w = view === 'watch', tir = shot && shot.mode === 'tir', z = clamp((clock - vt) / (tir ? .5 : 1.25), 0, 1), e = z * z * (3 - 2 * z), n = shot && shot.end || t, l = V(c.x, tir ? 0 : .02, c.z), o = w ? side : V(0, eye, .05);
      const at = q => [Math.atan2(q.x - o.x, o.z - q.z), Math.atan2(o.y, o.z - q.z)], [cx, cy] = at(c); let half = 0; // zoom assez large pour garder l'arrivée et la cible
      for (const q of [n, t]) { const [qx, qy] = at(q); half = Math.max(half, Math.tan(Math.abs(qx - cx) + .04) / camera.aspect, Math.tan(Math.abs(qy - cy) + .06)); }
      const wide = Math.atan(half) * 360 / Math.PI;
      if (s && s.y > .5 && !tir) l.y = (s.y - .3) * .75 * (1 - e * .8);
      return { p: o, l, f: lerp(baseF, clamp(wide, w ? 13 : 16, baseF), e), ty: 0, r: tir ? 9 : 6 };
    }
  }
}
let handX = 0, handT = 0, handGo = -1, drag = null, W = 1, H = 1;
function resize() {
  W = innerWidth; H = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(W, H, false);
  baseF = W < H ? 41 : 37; camera.aspect = W / H; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
const toScreen = p => { const q = p.clone().project(camera); return { x: (q.x + 1) / 2 * W, y: (1 - q.y) / 2 * H, z: q.z }; };
function placeHand(dt) {
  const hf = Math.tan(baseF * Math.PI / 360), z = 1.12; let s = drag ? clamp((drag.y - drag.y0) / 170, -.6, 1) : charge >= 0 ? .8 : 0;
  handT += (s - handT) * Math.min(1, dt * 16); let y = -hf * z * .64, dz = 0, rx = 0;
  if (handGo >= 0) { handGo += dt * 3.2; y += Math.sin(Math.min(handGo, 1) * 3.14) * .13 - Math.max(0, handGo - .5) * .7; dz = -.12 * Math.min(1, handGo * 2); rx = -Math.min(1, handGo * 2) * .7; if (handGo > 1.6) hand.visible = false; }
  handX += ((drag ? clamp((drag.x - drag.x0) / W * .5, -.09, .09) : 0) - handX) * Math.min(1, dt * 18);
  hand.position.set(handX, y - handT * .1 + Math.sin(clock * 1.7) * .002, -z + handT * .2 + dz);
  hand.rotation.set(.12 + rx + handT * .55, -.16, handT > 0 ? handT * .5 : 0);
}

// ---------- Geste ----------
const cv = $('view');
cv.addEventListener('pointerdown', e => {
  audio(); if (near && (phase === 'aim' || phase === 'order')) { near = false; return; }
  if (coin && coin.visible) { fast = true; return; } // toucher l'écran accélère la pièce
  if (film) return cut(); // toucher l'écran coupe le ralenti
  if (phase !== 'aim' && screen === 'play' && actor && actor.visible) { fast = true; if (!opt.quick) { opt.quick = true; keep(); } return; }
  if (phase !== 'aim' || drag) return; try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: e.timeStamp, h: [[e.clientX, e.clientY, e.timeStamp]] };
});
function flick() { // force : vitesse du doigt vers le haut (px/ms) ; direction : tout le trait, du point le plus bas au lâcher
  const h = drag.h, n = h.length - 1, end = h[n][2]; let best = 0;
  for (let i = n; i > 0 && end - h[i][2] < 130; i--) { let k = i; while (k > 0 && h[i][2] - h[k][2] < 90) k--; best = Math.max(best, (h[k][1] - h[i][1]) / Math.max(h[i][2] - h[k][2], 16)); }
  let low = n; for (let i = n; i >= 0 && end - h[i][2] < 320; i--) if (h[i][1] >= h[low][1]) low = i;
  return { up: best, dx: h[n][0] - h[low][0], dy: h[low][1] - h[n][1] };
}
const MID = [3, 2.1, 1.25]; // vitesse du doigt (px/ms) qui envoie à mi-jauge, selon la sensibilité faible, moyenne, forte
const swipe = v => .5 + Math.log(Math.max(v, .01) / MID[opt.sens]) / Math.log(16);
function elan() { // cible au-delà de 8,60 m : le même geste porte plus loin, pour qu'elle reste à portée du doigt ; en deçà, rien ne change
  if (tossing || !jack) return 0; const t = aimAt().p, p = (Math.hypot(t.x, t.z) - DMIN) / (DMAX - DMIN); return Math.max(0, (p - .62) * .8, p > .62 ? p - swipe(4.2) : 0);
}
const powerOf = v => clamp(swipe(v) + elan(), 0, 1.15); // au-delà de 1 : de quoi atteindre le fond du terrain
cv.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  for (const q of e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]) drag.h.push([q.clientX, q.clientY, q.timeStamp]);
  drag.x = e.clientX; drag.y = e.clientY; const f = flick(); $('fill').style.height = Math.min(1, powerOf(f.up)) * 100 + '%';
});
const done = e => {
  if (!drag || e.pointerId !== drag.id) return; drag.h.push([e.clientX, e.clientY, e.timeStamp]);
  const f = flick(), d = drag, moved = Math.hypot(e.clientX - d.x0, e.clientY - d.y0); $('fill').style.height = 0;
  if (e.type === 'pointercancel' || phase !== 'aim') { drag = null; return; }
  if (moved < 12 && e.timeStamp - d.t0 < 350) { drag = null; return tap(e.clientX, e.clientY); }
  if (!mode && !tossing) { drag = null; return choose(); }
  if (f.up < .3 || f.dy < 30 || Math.abs(f.dx) > f.dy * 1.7) { drag = null; status('Glissez franchement vers le haut'); return; }
  // On prolonge le trait depuis la boule jusqu'à la profondeur de la cible : la boule part là où le doigt pointe
  const t = aimAt().p, ty = toScreen(V(t.x, 0, t.z)).y, bx = W / 2, by = toScreen(V(0, 1.1, -1.05)).y, px = bx + f.dx / f.dy * Math.max(120, Math.min(by, H * .85) - ty);
  const ray = V(px / W * 2 - 1, 1 - ty / H * 2, .5).unproject(camera).sub(camera.position), X = camera.position.x + ray.x / ray.z * (t.z - camera.position.z);
  drag = null; shoot(powerOf(f.up), X);
};
cv.addEventListener('pointerup', done); cv.addEventListener('pointercancel', done);
function tap(x, y) { // toucher une boule pour la choisir comme cible ; le cochonnet se vise avec son bouton
  if (tossing) return;
  let b = null, m = 46; for (const q of live()) { const s = toScreen(q.p), d = Math.hypot(s.x - x, s.y - y); if (d < m) { m = d; b = q; } }
  if (b && mode) { target = b; setMode('tir'); } else if (b && b.team === 1 - TM) { target = b; status('Boule repérée.\nAppuyez sur Tirer pour la viser'); } // sans choix fait, toucher une boule ne choisit pas à la place du joueur
}
addEventListener('keydown', e => {
  if (phase !== 'aim' || screen !== 'play') return; const k = e.key.toLowerCase();
  if (k === 'p' && !tossing) setMode('point'); else if (k === 't' && !tossing) setMode('tir'); else if (k === 'arrowleft') keyAim -= .04; else if (k === 'arrowright') keyAim += .04;
  else if (k === ' ' && !e.repeat && document.activeElement.tagName !== 'BUTTON') { e.preventDefault(); audio(); charge = 0; }
});
addEventListener('keyup', e => { if (e.key === ' ' && charge >= 0 && phase === 'aim') { const p = 1 - Math.abs(1 - charge % 2); charge = -1; shoot(p, keyAim + gauss() * .03); } });

// ---------- Commandes ----------
for (const m of ['point', 'tir']) $(m).onclick = () => { audio(); if (phase === 'aim') { if (m === 'tir' && !(target && target.team === 1 - TM && !target.dead)) pick(); near = false; setMode(m); } $(m).blur(); };
$('noyer').onclick = () => { audio(); if ((phase === 'aim' || phase === 'order') && !tossing) { if (target === jack) pick(); else target = jack; setMode(phase === 'order' && target !== jack ? null : 'tir'); } $('noyer').blur(); };
$('keep').onclick = () => { audio(); if ((phase === 'aim' || phase === 'order') && !tossing) pass = { keep: true }; };
$('map').onclick = () => { near = !near; $('map').blur(); };
$('menu').onclick = () => { leave(); clear(); look('home'); show('home'); };
const sndUI = () => { $('sndw').style.display = opt.sound ? '' : 'none'; $('snd').setAttribute('aria-pressed', opt.sound); };
$('snd').onclick = () => { opt.sound = !opt.sound; if (ac) opt.sound ? ac.resume() : ac.suspend(); else audio(); sndUI(); keep(); }; sndUI();
const seg = (id, key) => { const bs = [...$(id).children], ui = () => bs.forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === opt[key])); bs.forEach(b => b.onclick = () => { opt[key] = +b.dataset.v; ui(); keep(); }); ui(); return ui; };
const duoName = t => (opt['n' + (t + 1)] || '').trim() || (CHARS[opt['d' + (t + 1)]] || {}).name || `Joueur ${t + 1}`;
const canNet = !!RELAIS && !!$('ver') && !!window.EventSource; $('loinb').hidden = !canNet; if (opt.duo === 2 && !canNet) opt.duo = 0; if (saved && saved.net && !canNet) saved = null;
const vsUI = () => { $('fmtw').hidden = opt.duo === 2; $('lvlw').hidden = opt.duo === 2 || !!opt.duo && opt.fmt === 1; $('lvlt').textContent = opt.duo ? 'Niveau des coéquipiers' : 'Niveau de l’ordinateur'; };
const uis = [vsUI, seg('duo', 'duo'), seg('fmt', 'fmt'), seg('lvl', 'lvl'), seg('to', 'to'), seg('aid', 'aid'), seg('sens', 'sens'), seg('ring', 'own'), seg('ter', 'ter'), seg('col', 'col')];
const panel = id => { for (const k of ['main', 'crew', 'prefs', 'pair', 'loin']) $(k).hidden = k !== id; $('cards').hidden = id !== 'cards'; };
for (const id of ['duo', 'fmt']) [...$(id).children].forEach(b => b.addEventListener('click', vsUI));
// salle d'attente : créer une partie et donner son code, ou entrer celui de l'autre
const myName = () => (opt.n1 || '').trim() || 'Joueur', loinMsg = t => { $('loinm').textContent = t; $('loinm').hidden = !t; };
function loinUI(code = '') { leave(); $('nl').value = opt.n1; $('code').value = code; $('salle').hidden = true; $('porte').hidden = false; $('creer').disabled = $('entrer').disabled = false; loinMsg(''); panel('loin'); }
$('nl').oninput = () => { opt.n1 = $('nl').value.slice(0, 10); keep(); };
$('code').oninput = () => { $('code').value = $('code').value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); };
for (const id of ['nl', 'code']) $(id).onkeydown = e => { if (e.key === 'Enter') $(id).blur(); };
const pas = 'Connexion impossible. Vérifiez internet et réessayez.';
$('creer').onclick = async () => {
  audio(); $('creer').disabled = $('entrer').disabled = true; loinMsg('Création de la partie…'); const to = opt.to, name = myName(); let S;
  try { S = await Salon.create({ n: name, to }); } catch (e) { loinUI(); return loinMsg(pas); }
  if ($('loin').hidden) return S.close(); net = S; S.open(); loinMsg(''); $('porte').hidden = true; $('salle').hidden = false; $('lecode').textContent = S.code;
  const k = setInterval(() => { if (net !== S) return clearInterval(k); if (S.d && typeof S.d.j === 'string') { clearInterval(k); start(false, netGame([name, twin(S.d.j, name)], to, 0, 0, tirage(0, 0))); } }, 150);
};
const twin = (b, a) => b === a ? b.slice(0, 8) + ' 2' : b; // deux fois le même prénom
$('entrer').onclick = async () => {
  audio(); const code = $('code').value; if (code.length < 4) return loinMsg('Le code a 4 lettres.'); $('creer').disabled = $('entrer').disabled = true; loinMsg('On rejoint la partie…'); let S;
  try { S = await Salon.join(code, myName()); } catch (e) { S = pas; }
  $('creer').disabled = $('entrer').disabled = false; if (typeof S === 'string') return loinMsg(S); if ($('loin').hidden) return S.close();
  net = S; S.open(); const k = setInterval(() => { if (net !== S) return clearInterval(k); if (S.d && S.d.i) { clearInterval(k); start(false, netGame([S.d.i.n, twin(myName(), S.d.i.n)], S.d.i.to, 1, 0, tirage(0, 0))); } }, 150);
};
$('envoi').onclick = () => { const text = `Rejoins-moi à la pétanque ! Code de la partie : ${net.code}`, url = location.origin + location.pathname + '?code=' + net.code; if (navigator.share) navigator.share({ text, url }).catch(() => {}); else if (navigator.clipboard) navigator.clipboard.writeText(text + '\n' + url).then(() => { $('envoi').textContent = 'Copié'; }, () => {}); };
$('back5').onclick = () => { if (net) Salon.write(net.code, undefined, 'DELETE').catch(() => {}); leave(); if ($('salle').hidden) panel('main'); else loinUI(); };
$('lienx').onclick = () => { leave(); show('home'); };
$('play').onclick = () => { audio(); if (opt.duo === 2) return loinUI(); if (opt.duo) { pairUI(); return panel('pair'); } panel('cards'); cardsUI(); };
function pairUI() { $('l1').textContent = `Boules ${opt.col ? 'noires' : 'argentées'}`; $('l2').textContent = `Boules ${opt.col ? 'argentées' : 'noires'}`; [1, 2].forEach(k => { $('n' + k).value = opt['n' + k]; $('n' + k).placeholder = `Joueur ${k}`; }); const solo = opt.fmt === 1; $('pairgo').textContent = solo ? 'Commencer' : 'Continuer'; $('pairc').hidden = !solo; $('pairt').textContent = solo ? 'Vous vous passez le téléphone à chaque tour.' : 'Chacun mène son équipe et choisit ses coéquipiers, joués par l’ordinateur.'; }
[1, 2].forEach(k => { $('n' + k).oninput = () => { opt['n' + k] = $('n' + k).value.slice(0, 10); keep(); }; $('n' + k).onkeydown = e => { if (e.key === 'Enter') $('n' + k).blur(); }; });
$('pairgo').onclick = () => { audio(); if (opt.fmt === 1) start(false); else { panel('cards'); cardsUI(); } };
$('pairc').onclick = () => { audio(); panel('cards'); cardsUI(); };
$('back4').onclick = () => panel('main');
$('prefb').onclick = () => { audio(); panel('prefs'); };
$('begin').onclick = () => { audio(); start(false); }; $('again').onclick = () => { audio(); if (game && game.net) again(); else start(false); };
$('back').onclick = () => panel('cards'); $('back2').onclick = () => panel('main'); $('back3').onclick = () => panel(opt.duo ? 'pair' : 'main');
$('next').onclick = () => { audio(); if (opt.fmt === 1 || opt.duo) start(false); else { panel('crew'); crewUI(); } };
const draw = (n, not = []) => { const l = CHARS.map((_, i) => i).filter(i => !not.includes(i)); for (let i = l.length - 1; i > 0; i--) { const k = Math.random() * (i + 1) | 0; [l[i], l[k]] = [l[k], l[i]]; } return l.slice(0, n); };
const KEY = () => opt.duo ? { me: 'd1', wi: 'wd', vs: 'vd' } : { me: 'me', wi: 'wi', vs: 'vs' }, foes = () => opt.fmt - (opt.duo ? 1 : 0); // les choix faits à deux ne touchent pas ceux des parties contre l'ordinateur
const self = () => (opt.duo ? [opt.d1, opt.d2] : [opt.me]).filter(x => x !== null);
$('dice').onclick = () => { const k = KEY(); opt[k.wi] = draw(opt.fmt - 1, self()); opt[k.vs] = draw(foes(), [...self(), ...opt[k.wi]]); cardsUI(); keep(); };
$('clear').onclick = () => { const k = KEY(); opt[k.wi] = []; opt[k.vs] = []; if (opt.duo) opt.d1 = opt.d2 = null; cardsUI(); keep(); };
$('dicevs').onclick = () => { const k = KEY(); opt[k.vs] = draw(foes(), [...self(), ...opt[k.wi]]); cardsUI(); keep(); }; // mes coéquipiers ne changent pas
const pick2 = (side, id) => {
  const k = KEY();
  if (side > 1) { // incarner ce personnage (2 : moi, ou le joueur 1 ; 3 : le joueur 2)
    const me = side === 3 ? 'd2' : k.me, not = side === 3 ? 'd1' : 'd2', old = opt[me], swap = l => l.map(x => x === id ? old : x).filter(x => x !== null);
    if (old === id) opt[me] = null; else { opt[k.wi] = swap(opt[k.wi]); opt[k.vs] = swap(opt[k.vs]); if (opt.duo && opt[not] === id) opt[not] = old; opt[me] = id; } cardsUI(); keep(); return;
  }
  if (opt[k.me] === id) opt[k.me] = null; if (opt.duo && opt.d2 === id) opt.d2 = null; // side 0 : avec nous, 1 : contre nous ; quand c'est complet, le plus ancien laisse sa place
  const n = opt.fmt, mine = side ? k.vs : k.wi, other = side ? k.wi : k.vs, max = side ? foes() : n - 1; let a = opt[mine].slice(0, max);
  opt[other] = opt[other].slice(0, side ? n - 1 : foes()).filter(x => x !== id); a = a.includes(id) ? a.filter(x => x !== id) : [...a, id].slice(-max); opt[mine] = a; cardsUI(); keep();
};
let cards = null;
function cardsUI() {
  const n = opt.fmt, k = KEY(), duo = !!opt.duo, wi = opt[k.wi] = opt[k.wi].slice(0, n - 1), vs = opt[k.vs] = opt[k.vs].slice(0, foes()), who = duo ? [duoTag(0), duoTag(1)] : null;
  if (!cards) { // fiches construites une fois, les photos arrivent une par une
    cards = CHARS.map((c, id) => {
      const el = document.createElement('article'); el.innerHTML = '<div class="ph"><img alt=""></div><div class="tx"><h3></h3><em></em><p class="bio"></p><div class="st"><span>Point</span><i><b></b></i><b></b><span>Tir</span><i><b></b></i><b></b></div></div><p class="at"><b></b> <span></span></p><div class="ch"><button></button><button></button><button></button><button></button></div>';
      const q = x => el.querySelector(x), b = el.querySelectorAll('.st i b'), v = el.querySelectorAll('.st > b'); const u = el.querySelectorAll('.ch button');
      q('h3').textContent = c.name; q('em').textContent = c.nick; q('.bio').textContent = c.bio; q('.at b').textContent = c.atout + '.'; q('.at span').textContent = c.does; q('.ph').style.background = c.bg; q('img').alt = 'Portrait de ' + c.name;
      [c.point, c.tir].forEach((x, i) => { b[i].style.width = x * 10 + '%'; v[i].textContent = x; }); u.forEach((x, side) => { x.id = `pick${id}-${side}`; x.onclick = () => { audio(); pick2(side, id); }; });
      return { el, u, img: q('img') };
    });
    const order = [ME, ...CHARS.keys()].slice(0, CHARS.length); $('list').replaceChildren(...order.map(i => cards[i].el)); let i = 0; const shoot1 = () => { if (i < order.length) { cards[order[i]].img.src = portrait(order[i]); i++; cardsHead(); setTimeout(shoot1, 0); } }; setTimeout(shoot1, 60);
  }
  cards.forEach(({ el, u }, id) => { u[0].hidden = n === 1; u[1].hidden = duo && n === 1; u[3].hidden = !duo; (duo ? [`Avec ${who[0]}`, `Avec ${who[1]}`, who[0], who[1]] : ['Avec moi', 'Contre moi', 'C’est moi', '']).forEach((t, i) => { u[i].textContent = t; });
    const s = wi.includes(id) ? 0 : vs.includes(id) ? 1 : opt[k.me] === id ? 2 : duo && opt.d2 === id ? 3 : -1; el.className = ['', 'avec', 'contre', duo ? 'avec' : 'moi', 'contre'][s + 1]; el.classList.toggle('quad', duo && n > 1); u.forEach((b, i) => b.setAttribute('aria-pressed', s === i)); });
  $('dice').parentElement.hidden = duo && n === 1; $('dicevs').hidden = duo;
  cardsHead(); const a = n - 1 - wi.length, b = foes() - vs.length, need = a + b;
  $('clear').disabled = !wi.length && !vs.length && !(duo && self().length); $('next').disabled = !!need; $('next').textContent = need ? `Encore ${need} à choisir` : 'Continuer'; if (!need && (n === 1 || duo)) $('next').textContent = 'Commencer';
}
const duoTag = t => (opt['n' + (t + 1)] || '').trim() || `Joueur ${t + 1}`; // sur les fiches : le prénom, pas celui du personnage choisi
function cardsHead() { // les deux équipes, en haut de l'écran
  const duo = !!opt.duo, k = KEY(), slot = (id, me, tag = 'Vous') => { const d = document.createElement('div'), t = document.createElement('small'); d.className = 'slot'; if (me && id === null) { t.textContent = tag; d.classList.add('me'); } else if (id === undefined) t.textContent = '?'; else { const c = CHARS[id], im = document.createElement('img'); im.alt = ''; if (cards[id].img.src) im.src = cards[id].img.src; else im.hidden = true; d.style.background = c.bg; d.append(im); t.textContent = me ? tag : c.name; } const w = document.createElement('div'); w.append(d, t); return w; };
  $('ust').textContent = duo ? duoTag(0) : 'Votre équipe'; $('themh').textContent = duo ? duoTag(1) : 'En face';
  $('us').replaceChildren(slot(opt[k.me], true, duo ? '\u00a0' : 'Vous'), ...Array.from({ length: opt.fmt - 1 }, (_, i) => slot(opt[k.wi][i]))); $('themt').replaceChildren(...duo ? [slot(opt.d2, true, '\u00a0')] : [], ...Array.from({ length: foes() }, (_, i) => slot(opt[k.vs][i])));
}
function crewUI() { // désigner le pointeur et le tireur ; choisir quelqu'un qui a déjà l'autre rôle échange les deux
  const n = opt.fmt, names = ['Vous', ...opt.wi.map(id => CHARS[id].name)]; if (n === 2) { if (opt.pt > 1) opt.pt = opt.ti === 1 ? 0 : 1; opt.ti = 1 - opt.pt; }
  for (const [id, key, other] of [['pt', 'pt', 'ti'], ['ti', 'ti', 'pt']]) $(id).replaceChildren(...names.map((name, i) => {
    const b = document.createElement('button'); b.textContent = name; b.setAttribute('aria-pressed', opt[key] === i);
    b.onclick = () => { if (opt[other] === i) opt[other] = opt[key]; opt[key] = i; if (n === 2) opt[other] = 1 - i; crewUI(); keep(); }; return b; }));
  const m = [0, 1, 2].find(i => i !== opt.pt && i !== opt.ti); $('mid').textContent = n === 3 ? `${m ? names[m] + ' est' : 'Vous êtes'} au milieu : un peu des deux.` : 'Chacun reste libre de pointer ou de tirer pendant la partie.';
}
[...$('ter').children].forEach(b => b.addEventListener('click', () => setTerrain(opt.ter)));
const tryRing = () => { opt.sound = true; sndUI(); audio(); if (ac) { ringSteel(6, .75); setTimeout(() => ringSteel(1.2, .35), 420); } }; // un choc fort puis un doux
const ownUI = () => { $('sonb').textContent = mine ? 'Changer mon son' : 'Importer mon propre son'; $('own').hidden = !mine; };
[...$('ring').children].forEach(b => b.addEventListener('click', tryRing)); ownUI(); if (!mine) opt.own = 0;
$('sonb').onclick = () => { audio(); $('son').click(); };
$('son').onchange = async () => {
  const f = $('son').files[0], msg = t => { $('sonmsg').textContent = t; $('sonmsg').hidden = false; }; $('son').value = ''; if (!f) return; msg('Lecture du son…');
  try {
    const cx = ac || new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 44100, 44100), raw = await f.arrayBuffer(), y = trim(await new Promise((ok, no) => { const q = cx.decodeAudioData(raw, ok, no); if (q && q.then) q.then(ok, no); }));
    if (!y) return msg('Ce fichier est silencieux.');
    mine = y; opt.own = 1; let bin = ''; new Uint8Array(y.buffer).forEach(v => bin += String.fromCharCode(v)); let kept = true; try { localStorage.setItem('petanque-son', btoa(bin)); } catch (e) { kept = false; }
    ownUI(); uis.forEach(q => q()); keep(); msg(kept ? 'Votre son est en place sur cet appareil.' : 'Votre son est en place jusqu’à la fermeture de la page.'); tryRing();
  } catch (e) { msg('Ce fichier n’a pas pu être lu. Essayez un MP3 ou un WAV.'); }
};
$('train').onclick = () => { audio(); start(true); };
$('resume').onclick = () => { audio(); if (saved.net) online(saved, saved.net.code, saved.net.me); else start(false, saved); uis.forEach(f => f()); };
$('quit').onclick = () => { if (net) Salon.write(net.code, undefined, 'DELETE').catch(() => {}); leave(); clear(); look('home'); show('home'); };

// ---------- Vue de dessus ----------
const mc = $('map').querySelector('canvas'), mg = mc.getContext('2d');
function minimap() {
  $('map').hidden = !jack || jack.dead; if (!jack) return; $('mapt').textContent = near ? 'Revenir' : 'Aller voir';
  const R = 104, far = live().slice(0, 4).reduce((m, b) => Math.max(m, dist(b)), .7), sc = 92 / clamp(far + .15, .9, 2);
  mg.setTransform(1.5, 0, 0, 1.5, 0, 0); mg.fillStyle = '#dcc194'; mg.fillRect(0, 0, 208, 208); mg.strokeStyle = '#a98656'; mg.lineWidth = 2;
  for (const r of [.5, 1, 1.5]) { mg.beginPath(); mg.arc(R, R, r * sc, 0, 7); mg.stroke(); }
  // chaque boule porte son rang (1 : elle a le point). Les ronds sont plus gros que les vraies boules, pour lire le numéro : on les écarte un peu quand ils se chevauchent
  const L = ranked().map((b, i) => ({ b, n: i + 1, x: (b.p.x - jack.p.x) * sc, y: (b.p.z - jack.p.z) * sc })), r = 17;
  for (let k = 0; k < 30; k++) {
    for (const a of L) for (const c of L) if (c.n > a.n) { let dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy); if (d < 2 * r) { if (d < .01) { dx = 1; dy = 0; d = 1; } const o = (2 * r - d) / d; a.x -= dx * o * .15; a.y -= dy * o * .15; c.x += dx * o * .85; c.y += dy * o * .85; /* la mieux placée bouge le moins */ } }
    for (const a of L) { const d = Math.hypot(a.x, a.y) || .01; if (d < r + 8) { a.x *= (r + 8) / d; a.y *= (r + 8) / d; } }
  }
  mg.textAlign = 'center'; mg.textBaseline = 'middle';
  for (const { b, n, x, y } of L.reverse()) {
    mg.beginPath(); mg.arc(R + x, R + y, r - 1.5, 0, 7); mg.fillStyle = b.team === noir ? '#23262d' : '#f3f7fb'; mg.fill(); mg.lineWidth = n === 1 ? 5 : 3; mg.strokeStyle = b.team === noir ? '#000' : '#174f9c'; mg.stroke();
    mg.fillStyle = b.team === noir ? '#fff' : '#0f2f63'; mg.font = `700 ${n > 9 ? 22 : 26}px Figtree, sans-serif`; mg.fillText(n, R + x, R + y + 1.5);
  }
  mg.beginPath(); mg.arc(R, R, 6, 0, 7); mg.fillStyle = '#ff4a12'; mg.fill(); mg.lineWidth = 3; mg.strokeStyle = '#7a1d00'; mg.stroke();
}
const ranked = () => live().filter(b => !b.air && b.p.z < -2); // les boules posées, de la plus proche du cochonnet à la plus loin
const tags = [];
function ranks() { // vue de près : le même numéro, au milieu de chaque vraie boule
  const L = near && jack && !jack.dead && cam.p.z < -1.5 ? ranked() : [];
  while (tags.length < L.length) { const e = document.createElement('b'); $('nums').append(e); tags.push(e); }
  tags.forEach((e, i) => {
    const b = L[i], s = b && toScreen(b.p); e.hidden = !b || s.z > 1; if (e.hidden) return; const k = Math.hypot(b.p.x - cam.p.x, b.p.y - cam.p.y, b.p.z - cam.p.z), px = b.r / k / Math.tan(cam.f * Math.PI / 360) * H / 2;
    if (e.textContent !== String(i + 1)) e.textContent = i + 1; e.className = b.team === noir ? 'o' : ''; e.style.fontSize = Math.max(15, px * 1.15) + 'px'; e.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-50%)`;
  });
}

// ---------- Boucle ----------
let prev = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const real = clamp((now - prev) / 1000, 0, .05); prev = now; if (slow > 0) slow -= real; const dt = real * (slow > 0 ? .22 : 1) * (fast ? 2.8 : 1) * (film && !(slow > 0) ? tempo(real) : 1); clock += dt;
  acc += dt; while (acc >= STEP) { for (const b of all()) b.q ? b.q.copy(b.p) : b.q = b.p.clone(); physics(STEP); acc -= STEP; }
  let roll = 0; for (const b of all()) { spinMesh(b, dt); if (b.on && !b.air && !b.dead) roll = Math.max(roll, Math.hypot(b.v.x, b.v.z) * ear(b.p.z)); }
  if (ac) rollG.gain.setTargetAtTime(opt.sound ? Math.min(.22, roll * .1) : 0, ac.currentTime, .05);
  for (const s of dust) if (s.life > 0) { s.life -= dt * 1.5; s.v.multiplyScalar(1 - dt * 2.5); s.position.addScaledVector(s.v, dt); s.scale.setScalar(s.size * (2.4 - s.life * 1.4)); s.material.opacity = Math.max(0, s.life) * .5; s.visible = s.life > 0; }
  const W0 = waiters; waiters = []; const r0 = run, keepW = W0.filter(w => { if (w.cond()) { w.res(); return false; } return true; }); if (r0 === run) waiters = keepW.concat(waiters);
  const g = film && (film.cut || clock - film.c > .1) ? filmCam() : goal(), a = 1 - Math.exp(-real * g.r * (fast ? 2 : 1)); if (film && film.cut === 1) { film.cut = 2; cam.p.copy(g.p); cam.l.copy(g.l); cam.f = g.f; cam.ty = 0; } cam.p.lerp(g.p, a); cam.l.lerp(g.l, a); cam.f += (g.f - cam.f) * a; cam.ty += (g.ty - cam.ty) * a;
  camera.position.copy(cam.p); camera.fov = cam.f; camera.updateProjectionMatrix(); camera.lookAt(cam.l); camera.rotateX(Math.atan(-cam.ty * Math.tan(cam.f * Math.PI / 360)));
  const wasNear = cam.p.z < -.6 || !!film && clock - film.c > .3; if (phase === 'aim' || handGo >= 0) hand.visible = !wasNear && handGo < 1.6; else if (phase !== 'fly') hand.visible = false;
  if (charge >= 0) { charge += real * .75; $('fill').style.height = (1 - Math.abs(1 - charge % 2)) * 100 + '%'; }
  placeHand(real); world.feet.visible = cam.p.z < 2 && phase !== 'rival' && view !== 'watch' && view !== 'home';
  camera.updateMatrixWorld();
  if (screen === 'play') {
    minimap(); ranks(); $('status').style.visibility = near ? 'hidden' : ''; const t = (phase === 'aim' || phase === 'order') && jack && !(near && mode !== 'tir') ? aimAt() : null; $('mark').hidden = !t; $('kaim').hidden = phase !== 'aim' || !keyAim || near;
    if (!$('kaim').hidden) { const s = toScreen(V(keyAim, 0, aimAt().p.z)); $('kaim').style.transform = `translate(${s.x}px,${s.y}px)`; }
    if (t) { const s = toScreen(V(t.p.x, t.r * 2, t.p.z)); $('mark').style.transform = `translate(${s.x}px,${s.y + Math.sin(clock * 4) * 2}px)`; }
  }
  renderer.render(scene, camera);
}

// Reprise après une mise à jour de la page, ou menu
const boot = d => { setTerrain(opt.ter); if (d && d.game && d.playing && !d.game.net) { saved = d.game; start(false, saved); } else { show('home'); } uis.forEach(f => f()); const inv = (/[?&]code=([A-Za-z]{4})\b/.exec(location.search) || [])[1]; if (inv && canNet) { history.replaceState(null, '', location.pathname); opt.duo = 2; uis.forEach(f => f()); loinUI(inv.toUpperCase()); } $('load').style.opacity = 0; setTimeout(() => $('load').remove(), 500); requestAnimationFrame(frame); };
const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => ({ game: saved, playing: screen === 'play' && !!game && !game.train }));
if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
window.petanque = { get s() { return { phase, screen, game, view, mode, balls: balls.map(b => ({ ...snapBall(b), y: b.p.y, hit: b.hit && b.hit.kind })), jack: jack && snapBall(jack), shot: shot && { p: shot.p.toArray(), mode: shot.mode } }; }, shoot, setMode, start };
}
