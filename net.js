// Partie à distance : chaque lancer passe par un relais (Firebase Realtime Database, en HTTP simple, sans bibliothèque).
// Une partie = /p/CODE : i (création), j (invité), e/n (départ du lancer n), r/n (arrivée du lancer n), o/0 et o/1 (présence)
const RELAIS = 'https://petanque-fe1d7-default-rtdb.europe-west1.firebasedatabase.app'; // adresse de la base, sans barre à la fin ; vide : le mode à distance n'est pas proposé
const NET_V = 3; // à augmenter si le format des échanges change
class Salon {
  constructor(code, me) { this.code = code; this.me = me; this.d = null; this.up = false; this.gone = false; this.seen = 0; this.beat = 0; this.last = 0; this.url = `${RELAIS}/p/${code}`; }
  static code() { const A = 'BCDFGHJKLMNPRSTVWXZ', r = crypto.getRandomValues(new Uint32Array(4)); return [...r].map(x => A[x % A.length]).join(''); }
  static async write(path, body, method = 'PUT') { // true : écrit, false : refusé (déjà pris), exception : pas de réseau
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
    try { const r = await fetch(`${RELAIS}/p/${path}.json?print=silent`, { method, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl.signal }); if (r.ok) return true; if (r.status === 401 || r.status === 403) return false; throw new Error('relais ' + r.status); }
    finally { clearTimeout(t); }
  }
  static async create(info) { for (let k = 0; k < 6; k++) { const c = Salon.code(); if (await Salon.write(c, { i: { ...info, v: NET_V, t: { '.sv': 'timestamp' } } })) return new Salon(c, 0); } throw new Error('codes'); }
  static async join(code, name) { // renvoie un salon, ou le motif du refus
    const r = await fetch(`${RELAIS}/p/${code}/i.json`, { cache: 'no-store' }); if (!r.ok) throw new Error('relais ' + r.status); const i = await r.json();
    if (!i) return 'Aucune partie avec ce code.'; if (i.v !== NET_V) return 'Vos deux jeux n’ont pas la même version. Mettez-les à jour.';
    if (!await Salon.write(code + '/j', name)) return 'Cette partie a déjà ses deux joueurs.'; return new Salon(code, 1);
  }
  open() { // écoute en direct ; se rouvre seule après une coupure
    this.shut(); if (this.gone) return; const es = this.es = new EventSource(this.url + '.json'); this.last = Date.now();
    const put = e => { this.last = Date.now(); this.up = true; const { path, data } = JSON.parse(e.data); this.set(path, data); };
    es.addEventListener('put', put); es.addEventListener('patch', e => { this.last = Date.now(); const { path, data } = JSON.parse(e.data); for (const k in data) this.set(path.replace(/\/$/, '') + '/' + k, data[k]); });
    es.addEventListener('keep-alive', () => { this.last = Date.now(); this.up = true; }); es.onerror = () => { this.up = false; };
    if (!this.tick) { this.tick = setInterval(() => this.pulse(), 5000); this.wake = () => { if (!document.hidden) { this.beat = 0; this.open(); this.pulse(); } else this.hello(0); }; document.addEventListener('visibilitychange', this.wake); addEventListener('online', this.wake); this.pulse(); }
  }
  shut() { if (this.es) { this.es.close(); this.es = null; } this.up = false; }
  close() { this.gone = true; this.shut(); clearInterval(this.tick); this.tick = 0; if (this.wake) { document.removeEventListener('visibilitychange', this.wake); removeEventListener('online', this.wake); } this.hello(0); }
  hello(v) { Salon.write(`${this.code}/o/${this.me}`, v).catch(() => {}); }
  pulse() { // présence toutes les 20 s ; si le relais se tait plus de 45 s, ou si l'écoute est tombée, on rouvre
    const now = Date.now(); if (document.hidden) return; if (now - this.beat > 19000) { this.beat = now; this.hello({ '.sv': 'timestamp' }); }
    if (now - this.last > (this.up ? 45000 : 6000) || this.es && this.es.readyState === 2) this.open();
  }
  set(path, data) {
    const k = path.split('/').filter(Boolean); if (k[0] === 'o' || !k.length && data && data.o) { const o = k.length ? k.length > 1 ? +k[1] === 1 - this.me ? data : undefined : data && data[1 - this.me] : data.o[1 - this.me]; if (o !== undefined && o !== this.mate) { this.mate = o; this.seen = o ? Date.now() : 0; } }
    if (!k.length) { this.d = data; this.shutdown = !data; return; } if (!this.d) this.d = {};
    let o = this.d; for (const q of k.slice(0, -1)) o = o[q] = o[q] && typeof o[q] === 'object' ? o[q] : {}; if (data === null) delete o[k[k.length - 1]]; else o[k[k.length - 1]] = data;
  }
  get(kind, n) { const v = this.d && this.d[kind] && this.d[kind][n]; if (typeof v !== 'string') return null; try { return JSON.parse(v); } catch (e) { return null; } }
  async send(kind, n, o) { const body = JSON.stringify(o); for (let k = 0; k < 400; k++) { try { return await Salon.write(`${this.code}/${kind}/${n}`, body); } catch (e) { this.up = false; if (this.gone && k > 20) return false; await new Promise(r => setTimeout(r, Math.min(4000, 500 + k * 500))); } } return false; } // insiste jusqu'au retour du réseau
  away() { return !!this.mate && Date.now() - this.seen > 50000 || this.mate === 0; } // l'autre a quitté le jeu, ou ne donne plus signe de vie
}
