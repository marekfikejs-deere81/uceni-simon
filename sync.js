/*
  Název:   Synchronizace výsledků (sdílené pro všechny appky)
  Téma:    Posílá dokončená kola a průběh appek do Google tabulky rodiče, aby šla Šimonova historie
           otevřít na jakémkoli zařízení. Bez nastavené adresy nedělá nic a appky fungují jen lokálně.
  Datum:   2026-12-07
  Verze:   1.8 (nová appka Husitství a doba pohusitská)
  Nastavení: do SYNC_URL vlož adresu webové aplikace Google Apps Script (končí na /exec).
*/
window.UceniSync = (function(){
  'use strict';
  const SYNC_URL = 'https://script.google.com/macros/s/AKfycbyex0KfzQUKqWTkgGHqI6BRDBs3gdkizCgiuOlybS4KmmR4wbfqXS3Bf4serbeRtmsU7Q/exec';
  const QUEUE_KEY = 'uceni-sync-fronta-v1';
  const INIT_KEY = 'uceni-sync-uvod-v1';
  const LOG_KEY = 'uceni-historie-v1';
  const APP_IDS = ['mala-nasobilka','deleni-jednocifernym','slovni-druhy','urcovani-padu','vyjmenovana-slova','jpz-matematika','cisla-do-10000','nase-vlast','jpz-cestina','podmet-a-prisudek','husitstvi'];

  const read = (k, fb) => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch(e){ return fb; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} };

  function enqueue(msg){ const q = read(QUEUE_KEY, []); q.push(msg); write(QUEUE_KEY, q.slice(-300)); }

  let busy = false;
  async function flush(){
    if (!SYNC_URL || busy || (typeof navigator!=='undefined' && navigator.onLine===false)) return;
    busy = true;
    try {
      let q = read(QUEUE_KEY, []);
      while (q.length){
        // text/plain = bez CORS předletu; odpověď v režimu no-cors nevidíme, chyba sítě ale vyhodí výjimku
        await fetch(SYNC_URL, { method:'POST', mode:'no-cors', headers:{'Content-Type':'text/plain;charset=utf-8'}, body: JSON.stringify(q[0]) });
        q = read(QUEUE_KEY, []); q.shift(); write(QUEUE_KEY, q);
      }
    } catch(e) { /* offline – zkusí se příště */ }
    busy = false;
  }

  /* volá appka na konci kola: záznam kola + aktuální průběh appky */
  function push(round, state){
    if (!SYNC_URL) return;
    const states = {}; if (state) states[round.a] = state;
    enqueue({ rounds:[round], states });
    flush();
  }

  /* první spuštění se synchronizací: pošle vše, co už je v zařízení */
  function initialUpload(){
    if (!SYNC_URL || read(INIT_KEY, false)) return;
    const states = {};
    APP_IDS.forEach(id => { const s = read(id+'-v1', null); if (s) states[id] = s; });
    const rounds = read(LOG_KEY, []);
    if (rounds.length || Object.keys(states).length) enqueue({ rounds, states });
    write(INIT_KEY, true);
  }

  /* pro přehled: načte vše z tabulky */
  async function fetchAll(){
    if (!SYNC_URL) throw new Error('vypnuto');
    const r = await fetch(SYNC_URL + '?akce=data&_=' + Date.now(), { cache:'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json(); // { log:[...], states:{ id: stav } }
  }

  /* průběžný stav: při odchodu ze stránky appky (i z rozehraného kola) pošle její aktuální průběh, pokud se změnil */
  const SENT_KEY = 'uceni-sync-odeslano-v1';
  const pageApp = (location.pathname.split('/').pop() || '').replace(/\.html$/, '');
  function pushStateIfChanged(){
    if (!SYNC_URL || APP_IDS.indexOf(pageApp) < 0) return;
    let raw = null; try { raw = localStorage.getItem(pageApp+'-v1'); } catch(e){}
    if (!raw) return;
    const sent = read(SENT_KEY, {});
    if (sent[pageApp] === raw) return;
    try {
      const states = {}; states[pageApp] = JSON.parse(raw);
      fetch(SYNC_URL, { method:'POST', mode:'no-cors', keepalive:true, headers:{'Content-Type':'text/plain;charset=utf-8'}, body: JSON.stringify({ rounds:[], states }) })
        .then(() => { const s2 = read(SENT_KEY, {}); s2[pageApp] = raw; write(SENT_KEY, s2); }).catch(() => {});
    } catch(e){}
  }

  initialUpload();
  flush();
  if (typeof window!=='undefined'){
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') pushStateIfChanged(); });
    window.addEventListener('pagehide', pushStateIfChanged);
  }

  return { enabled: !!SYNC_URL, push, flush, fetchAll };
})();
