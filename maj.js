// Mises à jour de la version hors ligne : cherchées à l'ouverture et à chaque retour dans le jeu, installées dès qu'on est au menu
(() => {
  const el = document.getElementById('ver'), sw = navigator.serviceWorker, name = 'Version ' + el.dataset.v, $ = id => document.getElementById(id);
  let reg = null, ready = false, had = !!(sw && sw.controller), timer = 0;
  const say = (t, back) => { el.textContent = t; clearTimeout(timer); if (back) timer = setTimeout(() => { el.textContent = name; }, 3500); };
  const menu = () => !$('home').hidden && !$('main').hidden && $('cards').hidden; // jamais pendant une partie ou un choix
  setInterval(() => { el.hidden = !menu(); if (ready && menu()) { ready = false; location.reload(); } }, 400);
  if (!sw) return;
  const watch = w => { if (w && had) { say('Mise à jour en cours…'); w.addEventListener('statechange', () => { if (w.state === 'redundant') say('Mise à jour interrompue', true); }); } };
  sw.addEventListener('controllerchange', () => { if (had) ready = true; had = true; });
  const look = async tell => {
    if (tell) say('Recherche…');
    if (navigator.onLine === false) { if (tell) say('Pas de connexion internet', true); return; }
    try { if (!reg) { reg = await sw.register('sw.js'); reg.addEventListener('updatefound', () => watch(reg.installing)); if (had && reg.installing) watch(reg.installing); } await reg.update(); if (tell && !reg.installing && !reg.waiting && !ready) say(name + ' : à jour', true); }
    catch (e) { if (tell) say('Pas de connexion internet', true); }
  };
  el.onclick = () => look(true); look(false);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) look(false); });
})();
