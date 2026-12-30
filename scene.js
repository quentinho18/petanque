// Décor, matières et personnages. Unités : mètres. Le joueur est à l'origine et lance vers -z.
const BR = 0.052, JR = 0.028;               // rayons boule / cochonnet (un peu grossis pour la lisibilité)
const FIELD = { x: 2, near: 0.6, far: -12.6 }; // limites du terrain
const C = h => new THREE.Color(h).convertSRGBToLinear();
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
}

// Modeleur : union lissée de capsules, maillée par « surface nets ».
// p = [ax,ay,az, bx,by,bz, ra, rb, couleur]
function blob(prims, cell, k) {
  const P = prims.map(p => ({ p, c: C(p[8]), dx: p[3] - p[0], dy: p[4] - p[1], dz: p[5] - p[2] }));
  for (const q of P) q.l = q.dx * q.dx + q.dy * q.dy + q.dz * q.dz || 1e-9;
  const d1 = (q, x, y, z) => {
    const p = q.p, a = x - p[0], b = y - p[1], c = z - p[2];
    const t = Math.max(0, Math.min(1, (a * q.dx + b * q.dy + c * q.dz) / q.l));
    const u = a - q.dx * t, v = b - q.dy * t, w = c - q.dz * t;
    return Math.sqrt(u * u + v * v + w * w) - (p[6] + (p[7] - p[6]) * t);
  };
  const f = (x, y, z) => {
    let m = 9;
    for (const q of P) { const d = d1(q, x, y, z), h = Math.max(k - Math.abs(m - d), 0) / k; m = Math.min(m, d) - h * h * k / 4; }
    return m;
  };
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (const p of prims) for (let i = 0; i < 3; i++) {
    lo[i] = Math.min(lo[i], p[i] - p[6], p[i + 3] - p[7]); hi[i] = Math.max(hi[i], p[i] + p[6], p[i + 3] + p[7]);
  }
  const n = [0, 1, 2].map(i => { const e = 2 * cell + k * .4; lo[i] -= e; return Math.ceil((hi[i] + e - lo[i]) / cell) + 1; });
  const [nx, ny, nz] = n, id = (i, j, l) => i + nx * (j + ny * l);
  const g = new Float32Array(nx * ny * nz), vi = new Int32Array(nx * ny * nz).fill(-1);
  // Par blocs de 5 cellules : on ne calcule en détail que les blocs proches de la surface
  const B = 5, far = B * cell * .87 + 2 * cell + k, blocks = [];
  for (let l = 0; l < nz; l += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const m = f(lo[0] + (i + 2) * cell, lo[1] + (j + 2) * cell, lo[2] + (l + 2) * cell), full = Math.abs(m) < far;
    if (full) blocks.push([i, j, l]);
    for (let c = l; c < Math.min(l + B, nz); c++) for (let b = j; b < Math.min(j + B, ny); b++) for (let a = i; a < Math.min(i + B, nx); a++)
      g[id(a, b, c)] = full ? f(lo[0] + a * cell, lo[1] + b * cell, lo[2] + c * cell) : m;
  }
  const pos = [], nor = [], col = [], idx = [];
  const E = []; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) E.push([a, a | b]);
  for (let l = 0; l < nz - 1; l++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = []; for (let a = 0; a < 8; a++) v.push(g[id(i + (a & 1), j + (a >> 1 & 1), l + (a >> 2))]);
    let sx = 0, sy = 0, sz = 0, c = 0;
    for (const [a, b] of E) if (v[a] < 0 !== v[b] < 0) {
      const t = v[a] / (v[a] - v[b]);
      sx += (a & 1) + t * ((b & 1) - (a & 1)); sy += (a >> 1 & 1) + t * ((b >> 1 & 1) - (a >> 1 & 1)); sz += (a >> 2) + t * ((b >> 2) - (a >> 2)); c++;
    }
    if (!c) continue;
    const x = lo[0] + (i + sx / c) * cell, y = lo[1] + (j + sy / c) * cell, z = lo[2] + (l + sz / c) * cell, e = cell * .7;
    vi[id(i, j, l)] = pos.length / 3; pos.push(x, y, z);
    const N = V(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).normalize();
    nor.push(N.x, N.y, N.z);
    let r = 0, gg = 0, bl = 0, w = 0;
    for (const q of P) { const s = Math.pow(Math.max(d1(q, x, y, z), 0) / cell + .35, -6); r += q.c.r * s; gg += q.c.g * s; bl += q.c.b * s; w += s; }
    col.push(r / w, gg / w, bl / w);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let l = 1; l < nz - 1; l++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = g[id(i, j, l)] < 0;
    if (s !== g[id(i + 1, j, l)] < 0) quad(vi[id(i, j - 1, l - 1)], vi[id(i, j, l - 1)], vi[id(i, j, l)], vi[id(i, j - 1, l)], !s);
    if (s !== g[id(i, j + 1, l)] < 0) quad(vi[id(i - 1, j, l - 1)], vi[id(i - 1, j, l)], vi[id(i, j, l)], vi[id(i, j, l - 1)], !s);
    if (s !== g[id(i, j, l + 1)] < 0) quad(vi[id(i - 1, j - 1, l)], vi[id(i, j - 1, l)], vi[id(i, j, l)], vi[id(i - 1, j, l)], !s);
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  G.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  G.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  G.setIndex(idx);
  return new THREE.Mesh(G, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, side: THREE.DoubleSide }));
}

const SKIN = 0xc98f68;

function makeHand() { // main droite, paume vers le haut, autour d'une boule centrée à l'origine
  const p = [], R = BR + .0088;
  const onBall = (x, a) => { const r = Math.sqrt(R * R - x * x * .8); a *= Math.PI / 180; return [x, -Math.cos(a) * r, -Math.sin(a) * r]; };
  [[-.034, 88, .0082], [-.012, 108, .0092], [.012, 112, .0096], [.034, 102, .0092]].forEach(([x, tip, r]) => {
    const j = [onBall(x * .9, 12), onBall(x, tip * .45), onBall(x * 1.02, tip * .76), onBall(x * .95, tip)];
    for (let i = 0; i < 3; i++) p.push([...j[i], ...j[i + 1], r * (1.16 - i * .07), r * (1.09 - i * .07), SKIN]);
    p.push([...j[0], x * .72, -.07, .062, .0135, .017, SKIN]);
  });
  p.push([.03, -.062, .055, .057, -.034, .022, .019, .0145, SKIN], [.057, -.034, .022, .06, -.004, -.002, .0128, .0112, SKIN], [.06, -.004, -.002, .05, .022, -.022, .0112, .0092, SKIN]);
  p.push([-.012, -.072, .07, -.01, -.078, .13, .023, .024, SKIN], [.012, -.072, .07, .012, -.078, .13, .023, .024, SKIN]);
  p.push([0, -.078, .13, .015, -.1, .36, .029, .043, SKIN]);
  p.push([.013, -.098, .345, .018, -.103, .39, .055, .06, 0xf4f1e6], [.02, -.104, .4, .03, -.12, .62, .057, .07, 0xf4f1e6]);
  const m = blob(p, .0056, .012); m.material.roughness = .62; return m;
}

function makeHead({ cap = 0xffffff, skin = SKIN, hair = 0xd8d4cb, style = 'short', hat = 'cap', mous, beard, glasses, brows = 1, brow = hair }) {
  const p = [[0, 1.63, -.025, 0, 1.69, -.012, .079, .093, skin], [0, 1.5, .005, 0, 1.58, -.005, .054, .052, skin], [0, 1.668, -.1, 0, 1.648, -.122, .012, .0175, skin], [0, 1.595, -.055, 0, 1.6, -.06, .042, .042, skin]];
  for (const s of [-1, 1]) p.push([s * .091, 1.655, .002, s * .093, 1.64, .004, .02, .014, skin]);
  if (style !== 'bald') { p.push([0, 1.655, .035, 0, 1.71, .035, .077, .083, hair]); if (hat === 'none') p.push([-.03, 1.738, -.012, .035, 1.74, -.008, .072, .07, hair], [-.045, 1.752, -.06, .03, 1.76, -.062, .03, .034, hair]); }
  if (style === 'bun') p.push([0, 1.79, .06, 0, 1.8, .065, .045, .04, hair]);
  if (style === 'long') for (const s of [-1, 1]) p.push([s * .078, 1.69, .02, s * .1, 1.5, .03, .034, .03, hair], [s * .04, 1.68, .07, s * .05, 1.46, .07, .045, .036, hair]);
  if (style === 'curly') for (let i = 0; i < 15; i++) { const a = i * 2.4, u = i / 15; p.push([Math.cos(a) * .088, 1.65 + u * .13, .03 + Math.sin(a) * .07, Math.cos(a) * .09, 1.655 + u * .13, .03 + Math.sin(a) * .072, .036, .034, hair]); }
  if (mous) for (const s of [-1, 1]) p.push([s * .006, 1.625, -.112, s * .044, 1.612, -.094, .0125, .0065, hair]);
  if (beard) p.push([-.05, 1.61, -.062, 0, 1.577, -.08, .024, .031, hair], [.05, 1.61, -.062, 0, 1.577, -.08, .024, .031, hair], [-.075, 1.66, -.03, -.055, 1.6, -.055, .015, .024, hair], [.075, 1.66, -.03, .055, 1.6, -.055, .015, .024, hair]);
  if (hat === 'cap') p.push([0, 1.75, .02, 0, 1.752, -.045, .088, .082, cap], [-.045, 1.733, -.125, .045, 1.733, -.125, .013, .013, cap], [0, 1.738, -.09, 0, 1.733, -.145, .03, .014, cap]);
  if (hat === 'beret') for (let i = 0; i < 10; i++) { const a = i * .628; p.push([.012, 1.772, 0, .018 + Math.cos(a) * .088, 1.762, Math.sin(a) * .09, .036, .03, cap]); }
  if (hat === 'straw') { for (let i = 0; i < 18; i++) { const a = i * .349; p.push([0, 1.745, -.005, Math.cos(a) * .165, 1.735, -.005 + Math.sin(a) * .17, .014, .011, cap]); } p.push([0, 1.76, -.005, 0, 1.79, -.005, .088, .072, cap]); }
  const g = new THREE.Group(), m = blob(p, .0088, .012); m.castShadow = true; g.add(m);
  const add = (geo, color, x, y, z, o = {}) => { const q = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: C(color), roughness: o.r || .35 })); q.position.set(x, y, z); if (o.s) q.scale.set(...o.s); if (o.e) q.rotation.set(...o.e); g.add(q); };
  const ball = new THREE.SphereGeometry(1, 14, 10);
  for (const s of [-1, 1]) {
    add(ball, 0xfbf8f1, s * .034, 1.679, -.0885, { s: [.0165, .0165, .0125] }); add(ball, 0x2b1c14, s * .033, 1.678, -.0995, { s: [.0078, .0088, .0045] });
    add(ball, brow, s * .036, 1.705, -.0935, { s: [.02 * Math.sqrt(brows), .0042 * brows, .007], e: [0, s * .3, s * -.12], r: .9 });
    if (glasses) add(new THREE.TorusGeometry(.0245, .0032, 8, 24), glasses, s * .034, 1.678, -.108, { e: [0, s * .16, 0] });
  }
  if (glasses) add(ball, glasses, 0, 1.682, -.112, { s: [.012, .003, .003] });
  add(new THREE.TorusGeometry(beard ? .024 : .021, beard ? .0055 : .0036, 8, 16, 2.2), beard ? 0xc9736a : 0x8c3b34, 0, beard ? 1.613 : 1.619, beard ? -.1155 : -.1, { e: [beard ? .35 : .15, 0, 3.1416 + .47], r: .7 });
  return g;
}
function makeFineHead({ skin, hair, brow, stubble, brush, glasses }) { // tête plus détaillée : maillage fin, barbe et tempes peintes sur la peau
  const g = new THREE.Group(); g.position.y = -.024; const S = [-1, 1], ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const p = [[0, 1.705, .012, 0, 1.712, .022, .089, .09, skin], [0, 1.69, -.022, 0, 1.628, -.034, stubble ? .076 : .074, stubble ? .061 : .056, skin], [0, 1.592, -.058, 0, 1.6, -.06, .031, .034, skin], [0, 1.42, .012, 0, 1.5, .018, .066, .051, skin], [0, 1.5, .018, 0, 1.6, .012, .05, .05, skin],
    [0, 1.694, -.089, 0, 1.662, -.1085, .0065, .0112, skin], [0, 1.72, -.062, 0, 1.722, -.062, .034, .034, skin]];
  for (const s of S) p.push([s * (stubble ? .057 : .058), 1.63, .0, s * (stubble ? .025 : .02), 1.592, -.05, stubble ? .027 : .026, stubble ? .029 : .026, skin], [s * .036, 1.656, -.064, s * .04, 1.65, -.058, .026, .026, skin], [s * .0105, 1.6575, -.0995, s * .0105, 1.657, -.0985, .0066, .0066, skin]);
  const m = blob(p, .0046, .02), geo = m.geometry, P = geo.attributes.position, N = geo.attributes.normal, K = geo.attributes.color, h = C(hair), sk = C(skin), warm = C(0xd9775c);
  for (let i = 0; i < P.count; i++) {
    const x = Math.abs(P.getX(i)), y = P.getY(i), z = P.getZ(i), ear = 0;
    let b = 1 - ss(-.004, .005, y - (1.668 + z * .5)); b *= ss(1.566, 1.58, y - z * .12) * (1 - ss(.012, .03, z)); // joues et mâchoire
    b = Math.max(b, (1 - ss(1.6395, 1.644, y + x * .16)) * (1 - ss(.034, .042, x)) * ss(1.6, 1.615, y) * ss(.07, .08, -z)); // moustache
    b *= ss(.85, 1.2, Math.hypot(x / .0285, (y - 1.6165 - x * x * 9) / .0088)); // place de la bouche
    const t = ss(1.672 - .045 * ss(.015, .04, z), 1.705 - .045 * ss(.015, .04, z), y) * ss(-.03, -.016, z - Math.max(0, y - 1.71) * .3), side = Math.max(t, ss(-.034, -.024, z) * (1 - ss(.0, .014, z)) * ss(1.65, 1.66, y) * ss(.06, .07, x)); // tempes dégradées
    const full = b; if (stubble) b *= .43 + .12 * Math.sin(x * 900 + y * 1300) * Math.sin(z * 1100 - y * 700); // barbe de quelques jours
    const w = Math.max(b, side) * (1 - ear), blush = Math.exp(-(((x - .045) / .02) ** 2 + ((y - 1.655) / .014) ** 2)) * .22 + Math.exp(-((x / .014) ** 2 + ((y - 1.66) / .012) ** 2)) * .2 * ss(.1, .11, -z) + ear * .15, d = (stubble ? .0006 * full : .0042 * b) * (1 - ear) + .003 * side;
    const u = w * (b > side ? .93 : .96); K.setXYZ(i, ...['r', 'g', 'b'].map(c => (sk[c] * (1 - blush) + warm[c] * blush) * (1 - u) + h[c] * u)); P.setXYZ(i, P.getX(i) + N.getX(i) * d, y + N.getY(i) * d, z + N.getZ(i) * d);
  }
  geo.computeVertexNormals(); m.castShadow = true; g.add(m);
  for (const s of S) { const e = blob([[s * .0905, 1.69, .012, s * .096, 1.699, .016, .007, .0085, skin], [s * .096, 1.699, .016, s * .0975, 1.683, .024, .0085, .0075, skin], [s * .0975, 1.683, .024, s * .0885, 1.659, .012, .007, .0062, skin], [s * .088, 1.68, .014, s * .09, 1.674, .016, .0085, .007, warm.clone().lerp(sk, .6).convertLinearToSRGB().getHex()]], .003, .005); g.add(e); }
  // cheveux courts : un volume simple, puis des mèches creusées et éclaircies dans la surface
  const hm = blob(brush ? [[0, 1.722, .036, 0, 1.736, .016, .086, .083, hair], [0, 1.69, .05, 0, 1.72, .045, .064, .075, hair], [-.036, 1.77, -.034, .036, 1.77, -.034, .029, .029, hair], [-.03, 1.776, .004, .03, 1.776, .004, .034, .034, hair]] : [[0, 1.728, .036, 0, 1.742, .014, .086, .083, hair], [0, 1.69, .05, 0, 1.72, .045, .064, .075, hair], [-.04, 1.768, -.046, .04, 1.772, -.046, .031, .033, hair], [-.03, 1.782, .006, .03, 1.784, .008, .036, .036, hair], [-.012, 1.783, -.052, .032, 1.787, -.05, .024, .024, hair]], .0056, .03), hg = hm.geometry, Q = hg.attributes.position, M = hg.attributes.normal, L = hg.attributes.color;
  for (let i = 0; i < Q.count; i++) {
    const x = Q.getX(i), y = Q.getY(i), z = Q.getZ(i), u = x + z * .35 + .006 * Math.sin(z * 70) + .004 * Math.sin(z * 170 + x * 60), a = Math.sin(u * 420) * .55 + Math.sin(u * 713 + z * 90 + 1) * .45, top = ss(1.735, 1.77, y), d = a * (.0012 + .0022 * top);
    Q.setXYZ(i, x + M.getX(i) * d, y + M.getY(i) * d, z + M.getZ(i) * d); const k = 1 + a * .3; L.setXYZ(i, h.r * k, h.g * k, h.b * k);
  }
  hg.computeVertexNormals(); hm.castShadow = true; g.add(hm);
  const mat = (c, o = .4) => new THREE.MeshStandardMaterial({ color: C(c), roughness: o }), put = (geo, mt, x, y, z, s, e) => { const q = new THREE.Mesh(geo, mt); q.position.set(x, y, z); if (s) q.scale.set(...s); if (e) q.rotation.set(...e); g.add(q); return q; };
  const ball = new THREE.SphereGeometry(1, 24, 18), lid = new THREE.SphereGeometry(1, 24, 12, 0, 6.2832, 0, 1.5708), V3 = a => new THREE.Vector3(...a);
  const tube = (pts, rad, c, o) => { const q = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V3)), 20, rad, 8), mat(c, o)); g.add(q); return q; };
  for (const s of S) {
    const x = s * .0335, y = 1.685, z = -.0795;
    put(ball, mat(0xfdfaf4, .25), x, y, z, [.0178, .0156, .0148]); put(ball, mat(0x6b4022, .3), x - s * .0002, y - .0002, z - .0098, [.0094, .0094, .005]); put(ball, mat(0x120c09, .2), x - s * .0002, y - .0002, z - .0133, [.0052, .0052, .0028]);
    put(ball, new THREE.MeshBasicMaterial({ color: 0xffffff }), x - s * .0002 - .0026, y + .003, z - .0159, [.0015, .0015, .0008]);
    put(lid, mat(skin, .75), x, y + .0008, z, [.0186, .0164, .0162], [.46, 0, s * -.06]); // paupière
    tube([[x - s * .0165, y + .001, z - .0062], [x - s * .0075, y + .0072, z - .0142], [x + s * .005, y + .0075, z - .0142], [x + s * .0182, y + .0014, z - .0045]], .0013, 0x1d120c, .8);
  }
  if (glasses) { // lunettes rectangulaires aux coins arrondis
    const mt = mat(glasses, .35), y0 = 1.6845, z0 = -.1045, at = (s, t) => { const c = Math.cos(t), n = Math.sin(t), q = v => Math.sign(v) * Math.abs(v) ** .42, u = q(c) * .0275, v = q(n) * (n > 0 ? .0165 : .0175); return new THREE.Vector3(s * (.0365 + u * (n < 0 ? .94 : 1)), y0 + v, z0 + Math.max(0, u + .006) * .32); };
    for (const s of S) {
      const c = new THREE.CatmullRomCurve3(Array.from({ length: 28 }, (_, i) => at(s, i / 28 * 6.2832)), true); g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 72, .0021, 6, true), mt));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[s * .0638, 1.695, -.094], [s * .076, 1.695, -.082], [s * .0885, 1.694, -.04], [s * .0935, 1.692, .012]].map(V3)), 20, .0022, 6), mt));
      put(new THREE.PlaneGeometry(.052, .031), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .09, depthWrite: false }), s * .0365, y0, z0 + .003, null, [0, 3.1416 - s * .16, 0]);
    }
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-.0095, 1.691, -.1045], [0, 1.6935, -.1075], [.0095, 1.691, -.1045]].map(V3)), 10, .0022, 6), mt));
  }
  const B = []; for (const s of S) B.push([s * .0145, 1.7055, -.0935, s * .03, 1.7115, -.0925, .0046, .0052, brow], [s * .03, 1.7115, -.0925, s * .0535, 1.7065, -.076, .0052, .0026, brow]); g.add(blob(B, .0022, .004));
  tube([[-.0265, 1.6255, -.084], [-.013, 1.6185, -.0935], [0, 1.6165, -.0965], [.013, 1.6185, -.0935], [.0265, 1.6255, -.084]], .0023, 0x8d4238, .7);
  const lip = tube([[-.019, 1.6195, -.0885], [-.009, 1.6135, -.0945], [0, 1.6118, -.0965], [.009, 1.6135, -.0945], [.019, 1.6195, -.0885]], .0038, 0xd0776b, .55); lip.castShadow = false;
  return g;
}
function makePerson(o) {
  const { shirt, pants, skin = SKIN, arm = true, belly = .13, skirt, hood, chain, zip, stripes, tall = 1 } = o, p = [], sleeve = zip ? shirt : skin;
  for (const s of [-1, 1]) {
    if (skirt) p.push([s * .05, .98, 0, s * .085, .56, 0, .125, .15, pants], [s * .08, .55, 0, s * .09, .1, .02, .05, .038, skin]);
    else p.push([s * .085, .9, 0, s * .1, .5, -.01, .088, .064, pants], [s * .1, .5, -.01, s * .105, .1, .02, .064, .052, pants]);
    p.push([s * .105, .045, .03, s * .12, .04, -.12, .045, .042, 0x6b4a33], [s * .06, 1.0, 0, s * .1, 1.34, .01, belly, .125, shirt]);
  }
  p.push([-.16, 1.4, .01, .16, 1.4, .01, .07, .07, shirt], [0, 1.04, -.06, 0, 1.15, -.05, belly, belly * .9, shirt]); if (!o.fine) p.push([0, 1.45, .01, 0, 1.52, 0, .055, .052, skin]);
  for (const s of arm ? [-1, 1] : [-1]) p.push([s * .2, 1.39, .01, s * .25, 1.14, .02, .056, .055, shirt], [s * .25, 1.13, .02, s * .24, .9, -.05, zip ? .047 : .04, zip ? .042 : .034, sleeve], [s * .24, .86, -.06, s * .235, .82, -.07, .04, .034, skin]);
  const g = new THREE.Group(), m = blob(p, .022, .03); m.castShadow = true; g.add(m, o.fine ? makeFineHead(o) : makeHead(o)); g.scale.setScalar(tall);
  if (hood) { // sweat à capuche : col croisé devant, capuche posée dans le dos, bandes sur les épaules, cordons
    const q = [], at = t => { const c = Math.cos(t), f = Math.max(0, -Math.sin(t)); return [c * (.083 - f * .03), 1.474 - f * f * .07 + (1 - f) * .006, .018 + Math.sin(t) * (Math.sin(t) > 0 ? .075 : .098)]; };
    for (let i = 0; i < 28; i++) { const t = i / 28 * 6.2832, b = Math.max(0, Math.sin(t)); q.push([...at(t), ...at(t + .2244), .021 + b * .014, .021 + b * .014, shirt]); }
    q.push([-.055, 1.452, .1, .055, 1.452, .1, .042, .042, shirt], [-.03, 1.41, .135, .03, 1.41, .135, .045, .045, shirt], [0, 1.4, .135, 0, 1.33, .13, .045, .02, shirt]);
    const h = blob(q, .0085, .012); h.castShadow = true; g.add(h);
    for (const s of [-1, 1]) { const b = blob([[s * .105, 1.462, .012, s * .205, 1.437, .012, .024, .03, hood], [s * .205, 1.437, .012, s * .225, 1.42, .012, .03, .03, hood]], .0085, .01); g.add(b); const c = blob([[s * .022, 1.408, -.1, s * .027, 1.31, -.133, .0035, .0035, 0xe9e4da], [s * .027, 1.312, -.133, s * .0275, 1.297, -.136, .0052, .0052, 0xb9b2a4]], .004, .003); g.add(c); }
  }
  if (zip) { // veste de sport : col montant ouvert en V, fermeture, bandes sur les épaules et les manches
    const q = [], at = t => { const c = Math.cos(t), f = Math.max(0, -Math.sin(t)); return [c * (.074 - f * f * .062), 1.487 - f * f * .085, .016 + Math.sin(t) * (Math.sin(t) > 0 ? .066 : .1)]; };
    for (let i = 0; i < 28; i++) { const t = i / 28 * 6.2832; q.push([...at(t), ...at(t + .2244), .0165, .0165, shirt]); const [x, y, z] = at(t); q.push([x, y, z, x * 1.12, y - .04, z * 1.06, .0165, .022, shirt]); }
    const h = blob(q, .0078, .012); h.castShadow = true; g.add(h);
    g.add(blob([[0, 1.398, -.105, 0, 1.33, -.1345, .0032, .0032, 0x3b3d44], [0, 1.33, -.1345, 0, 1.16, -.142, .0032, .0032, 0x3b3d44], [0, 1.392, -.112, 0, 1.374, -.122, .0055, .0045, 0x8c9099]], .003, .003));
  }
  const band = (parent, pts) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(a => new THREE.Vector3(...a))), 40, .0052, 6), new THREE.MeshStandardMaterial({ color: C(stripes), roughness: .85 })); parent.add(m); };
  if (stripes) for (const s of [-1, 1]) for (const z of [-.02, .024]) {
    band(g, [[s * .1, 1.482, z], [s * .15, 1.47, z], [s * .2, 1.456, z], [s * .236, 1.434, z]]);
    if (s < 0 || arm) band(g, [[s * .236, 1.434, z], [s * .256, 1.39, z], [s * .279, 1.27, z], [s * .3015, 1.14, z + .005], [s * .294, 1.02, z - .025], [s * .2805, .91, z - .06]]);
  }
  if (chain) { const c = new THREE.Mesh(new THREE.TorusGeometry(.0585, .0019, 6, 48), new THREE.MeshStandardMaterial({ color: C(0xe0ac3c), roughness: .3, metalness: .35 })); c.scale.set(1, 1.2, 1); c.position.set(0, 1.487, -.007); c.rotation.x = 1.571 - .62; g.add(c); }
  if (!arm) {
    const a = blob([[0, 0, 0, .02, -.24, 0, .06, .056, shirt], [.02, -.25, 0, .02, -.5, -.02, zip ? .048 : .041, zip ? .042 : .034, sleeve], [.02, -.54, -.02, .02, -.6, -.02, .042, .036, skin]], .016, .025);
    a.position.set(.21, 1.39, .01); a.castShadow = true; g.add(a); g.arm = a;
    if (stripes) for (const z of [-.03, .014]) band(a, [[.026, .052, z], [.0575, .0, z], [.066, -.1, z], [.0745, -.23, z], [.0665, -.36, z - .008], [.0605, -.49, z - .018]]);
  }
  return g;
}

function makeBoule(kind) { // 0 = acier clair, lisse ; 1 = noire patinée, copiée sur la vraie boule du joueur : anthracite, usée par endroits jusqu'à l'acier, piquée de petits impacts
  if (!kind) {
    const map = canvasTex(512, 256, (g, w, h) => { // à peine nuancée, pour qu'on la voie rouler
      g.fillStyle = '#98a1ad'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) { const x = rnd(w), y = rnd(h), r = rnd(14, 46), q = g.createRadialGradient(x, y, 0, x, y, r), k = Math.random() < .5 ? '255,255,255' : '10,12,20', a = rnd(.03, .1); q.addColorStop(0, `rgba(${k},${a})`); q.addColorStop(1, `rgba(${k},0)`); g.fillStyle = q; for (const d of [-w, 0, w]) { g.save(); g.translate(d, 0); g.fillRect(x - r, y - r, 2 * r, 2 * r); g.restore(); } }
    });
    return new THREE.MeshPhongMaterial({ map, combine: THREE.MixOperation, reflectivity: .42, specular: C(0xffffff), shininess: 70 });
  }
  const w = 1024, h = 512, at = f => { const v = Math.acos(rnd(-1, 1)) / Math.PI; return { x: rnd(w), y: v * h, s: 1 / Math.max(.18, Math.sin(v * Math.PI)), t: rnd(6.28), e: rnd(.45, 1), k: Math.random(), ...f }; }; // s : compense l'étirement près des pôles
  const many = (n, f) => Array.from({ length: n }, () => at(f())), clouds = many(170, () => ({ r: rnd(24, 90), a: rnd(.1, .32) })), mott = many(1500, () => ({ r: rnd(4, 17), a: rnd(.06, .3) })), pits = many(70, () => ({ r: rnd(2.5, 6.5), a: rnd(.25, .65) })), nicks = many(1300, () => ({ r: rnd(1, 4.2), a: rnd(.06, .32) }));
  const put = (g, p, draw) => { for (const d of [-w, 0, w]) { if (p.x + d < -120 * p.s || p.x + d > w + 120 * p.s) continue; g.save(); g.translate(p.x + d, p.y); g.scale(p.s, 1); g.rotate(p.t); draw(); g.restore(); } };
  const blob = (g, p, c, a) => put(g, p, () => { g.scale(1, p.e); const q = g.createRadialGradient(0, 0, 0, 0, 0, p.r); q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(-p.r, -p.r, 2 * p.r, 2 * p.r); });
  const nick = (g, p, c, a) => put(g, p, () => { g.strokeStyle = `rgba(${c},${a})`; g.lineWidth = .8 + p.k * 1.1; g.lineCap = 'round'; g.beginPath(); g.moveTo(-p.r, 0); g.quadraticCurveTo(0, (p.e - .7) * p.r * 2.4, p.r, 0); g.stroke(); }); // éclats minuscules, dans tous les sens
  const map = canvasTex(w, h, g => {
    g.fillStyle = '#293139'; g.fillRect(0, 0, w, h);
    for (const p of clouds) blob(g, p, p.k < .4 ? '12,14,18' : p.k < .6 ? '66,50,45' : p.k < .85 ? '56,70,80' : '88,102,112', p.a);
    for (const p of mott) blob(g, p, p.k < .5 ? '10,12,16' : p.k < .6 ? '84,66,58' : '92,108,118', p.a);
    for (const p of nicks) nick(g, p, p.k < .35 ? '8,10,13' : '142,158,168', p.a * .55); for (const p of pits) blob(g, p, '6,7,10', p.a);
  });
  const bump = canvasTex(w, h, g => { g.fillStyle = '#909090'; g.fillRect(0, 0, w, h); for (const p of mott) blob(g, p, p.k < .5 ? '0,0,0' : '255,255,255', p.a * .5); for (const p of pits) blob(g, p, '0,0,0', p.a); for (const p of nicks) nick(g, p, '0,0,0', p.a * .5); });
  const wear = canvasTex(w, h, g => { g.fillStyle = '#6a6a6a'; g.fillRect(0, 0, w, h); for (const p of [...clouds, ...mott]) blob(g, p, p.k < .5 ? '0,0,0' : '255,255,255', p.a * 1.5); for (const p of nicks) nick(g, p, p.k < .35 ? '0,0,0' : '255,255,255', p.a); for (const p of pits) blob(g, p, '0,0,0', p.a); });
  const m = new THREE.MeshPhongMaterial({ map, bumpMap: bump, bumpScale: .0005, specularMap: wear, combine: THREE.MixOperation, reflectivity: .07, specular: C(0x7d9db8), shininess: 8 });
  m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <envmap_fragment>', `float ciel = max(0., inverseTransformDirection(normal, viewMatrix).y); outgoingLight += vec3(.1, .175, .24) * ciel * ciel * ciel * specularStrength * 2.;
#include <envmap_fragment>`); }; // métal mat : le ciel s'y reflète en une grande tache diffuse, plus vive là où l'acier est à nu
  return m;
}

function facade(w, h, o) {
  return canvasTex(512, Math.round(512 * h / w), (g, W, H) => {
    const u = W / w;
    g.fillStyle = o.wall; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '255,240,210' : '110,60,30'},${rnd(.015, .06)})`; g.beginPath(); g.ellipse(rnd(W), rnd(H), rnd(8, 60), rnd(5, 30), 0, 0, 7); g.fill(); }
    let s = g.createLinearGradient(0, 0, 0, H * .16); s.addColorStop(0, '#3b1c0f80'); s.addColorStop(1, '#3b1c0f00'); g.fillStyle = s; g.fillRect(0, 0, W, H * .16);
    g.fillStyle = '#0000001c'; g.fillRect(0, H - .7 * u, W, .7 * u);
    const win = (x, y, ww, hh, shut) => {
      g.fillStyle = '#efe2c8'; g.fillRect(x - 5, y - 5, ww + 10, hh + 12);
      const q = g.createLinearGradient(x, y, x + ww, y + hh); q.addColorStop(0, '#20384c'); q.addColorStop(.5, '#6f94a8'); q.addColorStop(1, '#1c2d3b'); g.fillStyle = q; g.fillRect(x, y, ww, hh);
      g.fillStyle = '#f7f1e2'; g.fillRect(x + ww / 2 - 1.5, y, 3, hh); g.fillRect(x, y + hh * .5, ww, 2.5);
      if (shut) for (const sx of [x - ww * .62 - 3, x + ww + 3]) {
        g.fillStyle = '#0000003a'; g.fillRect(sx + 4, y + 5, ww * .62, hh); g.fillStyle = o.shut; g.fillRect(sx, y, ww * .62, hh);
        g.fillStyle = '#00000024'; for (let k = 4; k < hh; k += 6) g.fillRect(sx + 3, y + k, ww * .62 - 6, 2);
      }
    };
    const n = o.cols, ww = .85 * u, hh = 1.45 * u;
    for (let i = 0; i < n; i++) { const x = W * (i + .5) / n - ww / 2; win(x, H - 5 * u, ww, hh, true); if (h > 7) win(x, H - 7.4 * u, ww, hh * .75, true); if (!o.shop && i !== o.door) win(x, H - 2.5 * u, ww, hh, true); }
    if (o.shop) {
      g.fillStyle = o.shut; g.fillRect(.4 * u, H - 3.5 * u, W - .8 * u, 3.5 * u);
      for (let i = 0; i < 4; i++) win(W * (i + .5) / 4 - .75 * u, H - 2.1 * u, 1.5 * u, 1.9 * u, false);
      g.fillStyle = '#fff6dd'; g.font = `400 ${.42 * u}px "Bowlby One",Figtree,sans-serif`; g.textAlign = 'center'; g.fillText(o.shop, W / 2, H - 2.98 * u);
    } else { const x = W * (o.door + .5) / n - .55 * u; g.fillStyle = '#efe2c8'; g.fillRect(x - 6, H - 2.5 * u - 6, 1.1 * u + 12, 2.5 * u + 6); g.fillStyle = o.shut; g.fillRect(x, H - 2.5 * u, 1.1 * u, 2.5 * u); g.fillStyle = '#0002'; g.fillRect(x + .5 * u, H - 2.5 * u, 3, 2.5 * u); }
  });
}

function makeStand(scene, ringColor, shoe, trouser) { // cercle réglementaire et pieds du joueur
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.27, .011, 8, 48), new THREE.MeshStandardMaterial({ color: C(ringColor), roughness: .45 })); ring.rotation.x = Math.PI / 2; ring.position.y = .01; ring.castShadow = ring.receiveShadow = true; scene.add(ring);
  const fp = []; for (const s of [-1, 1]) fp.push([s * .085, .035, .1, s * .1, .03, -.12, .042, .045, shoe], [s * .085, .012, .1, s * .1, .01, -.12, .044, .048, 0xe9dcb9], [s * .085, .07, .1, s * .09, .5, .13, .05, .07, trouser]);
  const feet = blob(fp, .011, .012); feet.castShadow = true; scene.add(feet); return feet;
}
function buildScene(scene) {
  // Ciel, collines
  const sky = new THREE.Mesh(new THREE.SphereGeometry(95, 24, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, toneMapped: false, map: canvasTex(8, 512, (g, w, h) => {
    const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#1f74bd'); q.addColorStop(.3, '#4ba2dc'); q.addColorStop(.46, '#a9d6ee'); q.addColorStop(.5, '#ffe9c4'); q.addColorStop(1, '#e8c795'); g.fillStyle = q; g.fillRect(0, 0, w, h); }) }));
  scene.add(sky);
  const hills = new THREE.Mesh(new THREE.CylinderGeometry(80, 80, 26, 48, 1, true), new THREE.MeshBasicMaterial({ side: THREE.BackSide, transparent: true, fog: false, toneMapped: false, map: canvasTex(4096, 512, (g, w, h) => {
    [['#a9c3d6', '#c9d8dc', 250, 90, 3], ['#8fae9f', '#b7c4a4', 320, 60, 7], ['#6e9164', '#a3ab72', 390, 36, 11]].forEach(([a, b, y0, amp, f]) => {
      const q = g.createLinearGradient(0, y0 - amp, 0, h); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) { const t = x / w * 6.2832; g.lineTo(x, y0 - amp * (.5 * Math.sin(t * f) + .3 * Math.sin(t * (f * 2 + 1) + 1) + .16 * Math.sin(t * (f * 5 + 2)) + .05 * Math.sin(t * 61))); }
      g.lineTo(w, h); g.fill();
    });
    for (let i = 0; i < 90; i++) { const x = rnd(w), s = rnd(26, 60); g.fillStyle = Math.random() < .5 ? '#3f6340' : '#4d7246'; g.beginPath(); g.ellipse(x, 430 - s * .3, s * .15, s, 0, 0, 7); g.fill(); }
  }) }));
  hills.position.y = 8; hills.rotation.y = 1.2; scene.add(hills);

  // Lumière
  scene.fog = new THREE.Fog(C(0xf3dcb4), 26, 110);
  scene.add(new THREE.HemisphereLight(C(0xcfe6ff), C(0xd2a468), .62));
  const sun = new THREE.DirectionalLight(C(0xffe3b0), 2.0);
  sun.position.set(-6, 9, 0); sun.target.position.set(0, 0, -6);
  Object.assign(sun.shadow.camera, { left: -7.2, right: 7.2, top: 5, bottom: -5, near: 1, far: 26 });
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .006; sun.shadow.radius = 2; sun.castShadow = true;
  scene.add(sun, sun.target);

  // Sol
  const gravel = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#cfae7c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { const x = rnd(w), y = rnd(h), r = rnd(30, 130); g.fillStyle = Math.random() < .5 ? 'rgba(240,215,170,.09)' : 'rgba(150,110,68,.07)'; for (const a of [-w, 0, w]) for (const b of [-h, 0, h]) { g.beginPath(); g.arc(x + a, y + b, r, 0, 7); g.fill(); } }
    for (let i = 0; i < 26000; i++) { g.fillStyle = ['#c3a273', '#e8d0a4', '#b3905f', '#f3e2bf', '#a98a63'][i % 5]; g.globalAlpha = rnd(.25, .8); g.fillRect(rnd(w), rnd(h), rnd(1, 3), rnd(1, 3)); }
    for (let i = 0; i < 1500; i++) { const x = rnd(w), y = rnd(h), r = rnd(1.6, 5), a = rnd(3); g.globalAlpha = .3; g.fillStyle = '#5c4021'; g.beginPath(); g.ellipse(x + r * .5, y + r * .4, r, r * .7, a, 0, 7); g.fill(); g.globalAlpha = .9; g.fillStyle = ['#efe0c2', '#cbb18a', '#b79b78', '#ddd2c0'][i % 4]; g.beginPath(); g.ellipse(x, y, r, r * .7, a, 0, 7); g.fill(); }
    g.globalAlpha = 1;
  }, [44, 44]);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(130, 130), new THREE.MeshStandardMaterial({ map: gravel, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  // Ombres des feuillages, peintes sur le sol
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(26, 30), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: canvasTex(512, 512, (g, w, h) => {
    g.scale(.5, .5); g.fillStyle = '#4a2c1c'; // demi-taille : l'agrandissement adoucit les bords
    for (const [cx, cy, R] of [[90, 200, 190], [60, 520, 210], [120, 880, 200], [960, 260, 170], [930, 640, 190], [980, 930, 170], [420, 120, 150], [700, 420, 95], [350, 660, 90]])
      for (let i = 0; i < R * 2.4; i++) { const a = rnd(6.283), d = Math.sqrt(Math.random()) * R; g.globalAlpha = rnd(.1, .34); g.beginPath(); g.ellipse(cx + Math.cos(a) * d * 1.2, cy + Math.sin(a) * d, rnd(5, 17), rnd(4, 11), rnd(3), 0, 7); g.fill(); }
  }) }));
  shade.rotation.x = -Math.PI / 2; shade.position.set(0, .004, -9); shade.renderOrder = 1; scene.add(shade);
  // Petits cailloux en relief
  const peb = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), 900), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V(1, 1, 1);
  for (let i = 0; i < 900; i++) { const s = rnd(.003, .0085); Q.setFromEuler(new THREE.Euler(rnd(6), rnd(6), 0)); peb.setMatrixAt(i, M.compose(V(rnd(-2, 2), s * .3, rnd(.5, -12.4)), Q, S.set(s * 1.4, s, s))); peb.setColorAt(i, C([0xd9c5a0, 0xb89d74, 0xefe3cb, 0x9c8464][i % 4])); }
  scene.add(peb);

  // Madriers
  const wood = canvasTex(1024, 64, (g, w, h) => { g.fillStyle = '#a77f52'; g.fillRect(0, 0, w, h); for (let i = 0; i < 240; i++) { g.fillStyle = `rgba(${i % 2 ? '70,42,20' : '225,190,140'},${rnd(.06, .25)})`; g.fillRect(rnd(w), rnd(h), rnd(60, 400), rnd(1, 3)); } });
  const wm = new THREE.MeshStandardMaterial({ map: wood, roughness: .9 });
  const plank = (x, z, l, ry) => { const m = new THREE.Mesh(new THREE.BoxGeometry(l, .16, .07), wm); m.position.set(x, .08, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; scene.add(m); };
  const L = 14.4, zc = -5.9;
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) plank(s * 2.09, zc - L / 2 + L / 8 + i * L / 4, L / 4 - .02, Math.PI / 2);
  plank(0, FIELD.far - .1, 4.2, 0);

  // Village
  const box = (w, h, d, mats, x, y, z, ry = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats); m.position.set(x, y + h / 2, z); m.rotation.y = ry; scene.add(m); return m; };
  const std = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: C(c), roughness: .95 }, o));
  const tiles = canvasTex(512, 128, (g, w, h) => { g.fillStyle = '#c4673f'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) { g.fillStyle = ['#d57d50', '#b85a35', '#cf7147', '#e09465'][Math.random() * 4 | 0]; g.fillRect(x, y, 13, 14); g.fillStyle = '#5a251455'; g.fillRect(x + 13, y, 3, 16); g.fillRect(x, y + 13, 16, 3); } }, [2, 1]);
  const house = (w, h, x, z, ry, o) => {
    const side = std(o.wall), f = new THREE.MeshStandardMaterial({ map: facade(w, h, o), roughness: .95 });
    box(w, h, 6, [side, side, side, side, f, side], x, 0, z, ry);
    const sh = new THREE.Shape(); sh.moveTo(-3.5, 0); sh.lineTo(3.5, 0); sh.lineTo(0, 1.5);
    const r = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: w + .5, bevelEnabled: false }), [side, new THREE.MeshStandardMaterial({ map: tiles, roughness: .9 })]);
    tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
    const grp = new THREE.Group(); r.rotation.y = Math.PI / 2; r.position.x = -(w + .5) / 2; grp.add(r); grp.position.set(x, h, z); grp.rotation.y = ry; scene.add(grp);
  };
  tiles.repeat.set(.5, .5);
  house(9, 5.6, 3.6, -27, 0, { wall: '#eeb765', shut: '#2f6f8f', cols: 4, shop: 'CAFÉ DE LA PLACE' });
  house(6.5, 6.6, 11.6, -26.4, -.12, { wall: '#e79a78', shut: '#4d7a5a', cols: 3, door: 1 });
  house(7.5, 5.2, -9.6, -26.6, .12, { wall: '#f1d49b', shut: '#6f8fb8', cols: 3, door: 0 });
  house(8, 6.2, -17.4, -22, .5, { wall: '#e8a565', shut: '#7b4a3a', cols: 3, door: 2 });
  house(8, 5.4, 19, -21, -.55, { wall: '#f3dfb8', shut: '#2f6f8f', cols: 3, door: 1 });
  // Clocher
  const stone = std(0xe6cfa2); box(3, 10.5, 3, stone, -4, 0, -37); box(3.5, .35, 3.5, stone, -4, 10.5, -37);
  for (const dx of [-.6, .6]) box(.6, 1.6, .1, std(0x4b3a30), -4 + dx, 8, -35.45);
  const iron = std(0x3a3a40); for (const [a, b] of [[-.8, -.8], [.8, -.8], [-.8, .8], [.8, .8]]) box(.07, 1.6, .07, iron, -4 + a, 10.8, -37 + b);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 6, 0, 6.3, 0, 1.57), std(0x3a3a40, { wireframe: true })); dome.position.set(-4, 12.4, -37); scene.add(dome);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(.2, .5, .8, 12), std(0x9a7434, { metalness: .6, roughness: .5 })); bell.position.set(-4, 11.7, -37); scene.add(bell);
  // Store, tables et parasols du café
  const stripes = canvasTex(256, 16, (g, w, h) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#fff7e6' : '#d8432b'; g.fillRect(i * 16, 0, 16, h); } });
  const aw = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 1.8), new THREE.MeshStandardMaterial({ map: stripes, side: THREE.DoubleSide, roughness: .9 })); aw.position.set(3.6, 2.12, -23.2); aw.rotation.x = -1.02; scene.add(aw);
  for (const [x, z, c] of [[1.2, -20.4, 0xffc928], [4.2, -20.9, 0xfff3dc], [7, -20.2, 0xffc928], [-7.6, -21, 0xfff3dc]]) {
    const p = new THREE.Mesh(new THREE.ConeGeometry(1.25, .5, 8), std(c, { side: THREE.DoubleSide, flatShading: true })); p.position.set(x, 2.35, z); scene.add(p);
    box(.05, 2.3, .05, std(0xf3ead8), x, 0, z); const t = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, .04, 16), std(0x2f6f8f)); t.position.set(x, .74, z); scene.add(t);
    for (const s of [-1, 1]) { box(.4, .05, .4, std(0x9c6b3f), x + s * .75, .44, z + .1); box(.05, .85, .4, std(0x9c6b3f), x + s * .95, 0, z + .1); }
  }

  // Platanes
  const bark = canvasTex(256, 512, (g, w, h) => { g.fillStyle = '#b5ab88'; g.fillRect(0, 0, w, h); for (let i = 0; i < 230; i++) { g.fillStyle = ['#d8d0ac', '#8b8565', '#9c9472', '#e6dfc0', '#777153'][i % 5]; g.globalAlpha = .75; g.beginPath(); const x = rnd(w), y = rnd(h), a = rnd(8, 26), b = rnd(14, 44); for (let k = 0; k < 8; k++) g.lineTo(x + Math.cos(k * .785) * a * rnd(.6, 1.1), y + Math.sin(k * .785) * b * rnd(.6, 1.1)); g.fill(); } });
  const bm = new THREE.MeshStandardMaterial({ map: bark, roughness: .95 });
  const leafT = canvasTex(256, 256, (g, w) => { for (let i = 0; i < 46; i++) { const a = rnd(6.283), d = Math.sqrt(Math.random()) * 100, s = rnd(15, 28); g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(rnd(6.28)); const v = rnd(150, 255) | 0; g.fillStyle = `rgb(${v * .92 | 0},${v},${v * .7 | 0})`; g.beginPath(); for (let k = 0; k <= 10; k++) { const t = k / 10 * 6.283, r = s * (k % 2 ? .62 : 1); g.lineTo(Math.cos(t) * r, Math.sin(t) * r); } g.fill(); g.restore(); } });
  const lm = new THREE.MeshLambertMaterial({ map: leafT, alphaTest: .45, side: THREE.DoubleSide, emissive: C(0x4a5d14), emissiveIntensity: .42 });
  const T = [[-3.7, -4.6, 1], [3.9, -7.6, 1.05], [-4.1, -11.2, 1.1], [4.3, -14, 1], [-6.6, -17.6, 1.05], [3.6, -1.4, 1], [-9, -9, 1.1], [9.4, -11, 1.1], [10.5, -18, 1]];
  const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), lm, T.length * 330); let n = 0;
  const limb = (a, b, r0, r1) => { const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, d.length(), 9), bm); m.position.copy(a).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); m.castShadow = true; scene.add(m); };
  for (const [x, z, s] of T) {
    const k = V(x + rnd(-.15, .15), 2.7 * s, z); limb(V(x, 0, z), k, .3 * s, .21 * s);
    const f = new THREE.Mesh(new THREE.CylinderGeometry(.3 * s, .45 * s, .35, 10), bm); f.position.set(x, .15, z); scene.add(f);
    const blobs = [];
    for (let i = 0; i < 6; i++) { const a = i * 1.05 + rnd(.5), e = V(x + Math.cos(a) * rnd(1.2, 1.9), rnd(4.1, 5.4) * s, z + Math.sin(a) * rnd(1.2, 1.9)); limb(k, e, .13 * s, .05); blobs.push(e); }
    blobs.push(V(x, 6 * s, z));
    for (let i = 0; i < 330; i++) { const b = blobs[i % 7], d = V(rnd(-1, 1), rnd(-.7, .8), rnd(-1, 1)).normalize().multiplyScalar(rnd(.75, 1.45)); Q.setFromEuler(new THREE.Euler(rnd(-1, 1), rnd(6.28), rnd(6.28))); const q = rnd(.65, 1.05); leaves.setMatrixAt(n, M.compose(d.clone().add(b), Q, S.set(q, q, q))); const l = .55 + .45 * (d.y + 1.2) / 2.4 - d.x * .1; leaves.setColorAt(n++, C([0x8fae3c, 0x7a9f38, 0xa8bd48, 0x6b9236][i % 4]).multiplyScalar(l)); }
  }
  scene.add(leaves);

  // Guirlande de la guinguette
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.055, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), 64); n = 0;
  const wire = new THREE.LineBasicMaterial({ color: 0x40352c });
  for (const [a, b] of [[V(-3.7, 3.3, -4.6), V(3.9, 3.3, -7.6)], [V(3.9, 3.3, -7.6), V(-4.1, 3.4, -11.2)], [V(-4.1, 3.4, -11.2), V(4.3, 3.4, -14)], [V(4.3, 3.4, -14), V(-6.6, 3.5, -17.6)]]) {
    const pts = []; for (let i = 0; i <= 16; i++) { const t = i / 16, p = a.clone().lerp(b, t); p.y -= Math.sin(t * Math.PI) * .55; pts.push(p); if (i < 16) { bulbs.setMatrixAt(n, M.makeTranslation(p.x, p.y - .08, p.z)); bulbs.setColorAt(n, new THREE.Color([0xffd23e, 0xff6b4a, 0xfff2cf, 0x4fb0e8][n++ % 4])); } }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wire));
  }
  scene.add(bulbs);

  // Spectateurs et banc
  [[2.75, -5.4, 1.75, { shirt: 0x5f8fb4, pants: 0xd9c9a4, cap: 0xf1ead7 }], [-2.8, -7.4, -1.6, { shirt: 0xf3efe2, pants: 0x44597a, cap: 0x7a4a35, belly: .16, mous: true }], [-2.75, -8.3, -1.35, { shirt: 0xd8674a, pants: 0x6a6a5c, cap: 0xf0d27a, hair: 0x4a3425 }], [3.1, -10, 1.9, { shirt: 0xf0c348, pants: 0x3f4f68, cap: 0x3a5c86 }]]
    .forEach(([x, z, r, o]) => { const p = makePerson(o); p.position.set(x, 0, z); p.rotation.y = r; scene.add(p); });
  for (let i = 0; i < 3; i++) box(1.7, .04, .12, wm, 2.9, .45, -3.4 + i * .14, Math.PI / 2).position.x = 2.8 + i * .14;
  for (const z of [-4, -2.7]) box(.4, .45, .1, std(0x4a4a4a), 2.94, 0, z);

  // L'autre côté de la place : façades et fontaine
  house(9, 5.8, -3.2, 15.5, Math.PI, { wall: '#f0c98a', shut: '#7b4a3a', cols: 4, shop: 'BOULANGERIE' }); house(7, 6.6, 6, 15, Math.PI + .1, { wall: '#e58f6e', shut: '#2f6f8f', cols: 3, door: 1 }); house(7.5, 5.4, -12.6, 13.6, Math.PI - .28, { wall: '#f4e1b6', shut: '#4d7a5a', cols: 3, door: 0 }); house(8, 6, 14.6, 11.5, Math.PI + .5, { wall: '#ecb060', shut: '#6f8fb8', cols: 3, door: 2 });
  const bac = (r0, r1, h, y, m) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 24), m); q.position.set(-1.2, y + h / 2, 8.2); scene.add(q); }; bac(1.5, 1.6, .55, 0, stone); bac(1.32, 1.32, .02, .55, std(0x4f9fbe, { roughness: .15 })); bac(.17, .26, 1.5, .5, stone); bac(.62, .2, .22, 1.7, stone); bac(.5, .5, .02, 1.91, std(0x6fb6cf, { roughness: .15 })); bac(.05, .13, .5, 1.9, stone);
  const stand = new THREE.Group(); return { stand, feet: makeStand(stand, 0xe0351f, 0x2f6f8f, 0xcdb88c) };
}
