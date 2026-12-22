/* Tapis Club — la table de poker (Miami, 1985).
   Une seule interface pour la vraie table (Gégé sur le serveur) et le mode entraînement (bots en local).
   createTable(root, opts) -> { update(t, myCards), destroy() }
   opts: { me, nameOf(slot), photoOf(slot), act(action, extra) -> Promise<bool>, show() -> Promise, react(emoji),
           says() -> {slot:{text,at}}, toast(msg), onChat() , practice: bool } */
import { Poker } from './poker.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SUIT = { s: '♠', h: '♥', d: '♦', c: '♣' };
const PHASES = [['preflop', 'Preflop'], ['flop', 'Flop'], ['turn', 'Turn'], ['river', 'River'], ['showdown', 'Showdown']];
const STATUS_FR = { Fold: 'Couché', Check: 'Check', Call: 'Suit', Bet: 'Mise', Raise: 'Relance', 'All-in': 'Tapis' };
const fmt = n => Math.round(n || 0).toLocaleString('fr-FR');

/* ---------- réglages (son, animations, raccourcis) ---------- */
const DEFAULT_KEYS = { fold: 'f', call: 'c', raise: 'r', allin: 'a', half: '1', threeq: '2', pot: '3' };
export const settings = (() => {
  let s = { sfx: true, ambience: false, music: false, anim: true, autoShow: false, fourColor: true, keys: { ...DEFAULT_KEYS } };
  try { const x = JSON.parse(localStorage.getItem('tapis.pk') || '{}'); s = { ...s, ...x, keys: { ...DEFAULT_KEYS, ...(x.keys || {}) } }; } catch (e) {}
  if (matchMedia('(prefers-reduced-motion: reduce)').matches && !localStorage.getItem('tapis.pk')) s.anim = false;
  return s;
})();
function saveSettings() { try { localStorage.setItem('tapis.pk', JSON.stringify(settings)); } catch (e) {} }

/* ---------- sons synthétisés (rien à télécharger) ---------- */
let AC = null, ambNode = null, musicTimer = null, MASTER = null;
/* tous les sons passent par un bus doux : volume bas, aigus adoucis */
function bus(a) { if (MASTER) return MASTER; const g = a.createGain(), f = a.createBiquadFilter(); g.gain.value = 0.32; f.type = 'lowpass'; f.frequency.value = 2600; f.Q.value = 0.5; g.connect(f).connect(a.destination); MASTER = g; return g; }
function ac() { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; } catch (e) { return null; } }
function noise(a, dur, freq, q, gain, type = 'bandpass', t0 = 0) {
  const len = Math.max(1, Math.floor(a.sampleRate * dur)), b = a.createBuffer(1, len, a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = b; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = gain;
  s.connect(f).connect(g).connect(bus(a)); s.start(a.currentTime + t0);
}
function tone(a, freq, dur, gain, type = 'sine', t0 = 0) {
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + t0;
  o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus(a)); o.start(t); o.stop(t + dur + 0.05);
}
export function sfx(name) {
  if (!settings.sfx) return; const a = ac(); if (!a) return;
  if (name === 'card') noise(a, 0.09, 1400, 0.7, 0.16, 'bandpass');
  if (name === 'flip') noise(a, 0.08, 1100, 0.7, 0.14, 'bandpass');
  if (name === 'chip') { tone(a, 1500, 0.07, 0.03, 'sine'); tone(a, 1900, 0.06, 0.02, 'sine', 0.05); }
  if (name === 'chips') { for (let i = 0; i < 4; i++) tone(a, 1300 + Math.random() * 500, 0.06, 0.02, 'sine', i * 0.06); }
  if (name === 'turn') { tone(a, 660, 0.35, 0.035); tone(a, 880, 0.45, 0.028, 'sine', 0.16); }
  if (name === 'check') { noise(a, 0.06, 220, 0.7, 0.22, 'lowpass'); noise(a, 0.06, 220, 0.7, 0.18, 'lowpass', 0.13); }
  if (name === 'fold') noise(a, 0.16, 600, 0.5, 0.08, 'lowpass');
  if (name === 'win') { [523, 659, 784].forEach((f, i) => tone(a, f, 0.6, 0.03, 'sine', i * 0.12)); }
}
/* bruit feutré du club */
export function setAmbience(on) {
  const a = ac(); if (!a) return;
  if (!on) { if (ambNode) { try { ambNode.stop(); } catch (e) {} ambNode = null; } return; }
  if (ambNode) return;
  const len = a.sampleRate * 4, b = a.createBuffer(2, len, a.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3; } }
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = b; s.loop = true; f.type = 'lowpass'; f.frequency.value = 500; g.gain.value = 0.06;
  s.connect(f).connect(g).connect(bus(a)); s.start(); ambNode = s;
}
/* petite boucle synthwave douce (Miami 85) */
export function setMusic(on) {
  clearInterval(musicTimer); musicTimer = null; if (!on) return;
  const a = ac(); if (!a) return;
  const chords = [[220, 261.6, 329.6], [174.6, 220, 261.6], [261.6, 329.6, 392], [196, 246.9, 293.7]];
  let step = 0;
  const bar = () => {
    const ch = chords[step % 4]; const t = a.currentTime;
    ch.forEach(fq => { const o = a.createOscillator(), g = a.createGain(), f = a.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = fq; f.type = 'lowpass'; f.frequency.value = 900;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.02, t + 0.6); g.gain.linearRampToValueAtTime(0.0001, t + 2.3); o.connect(f).connect(g).connect(bus(a)); o.start(t); o.stop(t + 2.4); });
    for (let i = 0; i < 8; i++) tone(a, ch[i % 3] * 2, 0.22, 0.012, 'triangle', i * 0.3);
    tone(a, ch[0] / 2, 1.1, 0.035, 'sine'); tone(a, ch[0] / 2, 1.1, 0.03, 'sine', 1.2);
    step++;
  };
  bar(); musicTimer = setInterval(bar, 2400);
}

/* ---------- petits morceaux d'interface ---------- */
export function cardHTML(c, cls = '') {
  if (!c) return `<div class="pc empty ${cls}"></div>`;
  const r = c[0] === 'T' ? '10' : c[0], s = SUIT[c[1]], red = 'hd'.includes(c[1]) ? 'red' : '';
  return `<div class="pc ${red} s-${c[1]} ${r === '10' ? 'ten' : ''} ${cls}" data-c="${esc(c)}"><span class="cr">${r}</span><i class="ci">${s}</i><span class="cs">${s}</span></div>`;
}
const backHTML = (cls = '') => `<div class="pc back ${cls}"></div>`;
function chipsHTML(n) {
  const cols = n >= 1000 ? ['#141414', '#141414', '#f2c14e'] : n >= 200 ? ['#1f5fbf', '#1f5fbf', '#141414'] : n >= 50 ? ['#2f8f4e', '#2f8f4e', '#1f5fbf'] : ['#e5383b', '#e5383b', '#f6efe0'];
  const k = Math.min(4, 1 + Math.floor(Math.log10(Math.max(1, n))));
  return `<span class="stack">${Array.from({ length: k }, (_, i) => `<i style="--c:${cols[i % 3]};--i:${i}"></i>`).join('')}</span>`;
}
const GEGE = `<svg viewBox="0 0 64 64" class="gegesvg" aria-label="Gégé le croupier"><circle cx="32" cy="32" r="31" fill="#141414" stroke="#f2c14e" stroke-width="2"/><path d="M14 64c2-12 9-18 18-18s16 6 18 18" fill="#f6efe0"/><path d="M26 47l-6-3v8zM38 47l6-3v8z" fill="#e5383b"/><circle cx="32" cy="48" r="2.4" fill="#a8212a"/><ellipse cx="32" cy="30" rx="12" ry="14" fill="#d6a07a"/><path d="M19 26c0-11 26-11 26 0l-2-4c-6-5-16-5-22 0z" fill="#2b1a10"/><path d="M18 22h28l-3-6H21z" fill="#141414"/><rect x="17" y="21" width="30" height="3" rx="1" fill="#e5383b"/><circle cx="27" cy="30" r="1.6" fill="#141414"/><circle cx="37" cy="30" r="1.6" fill="#141414"/><path d="M26 37q6 3 12 0" stroke="#141414" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M25 34q7-3 14 0" stroke="#2b1a10" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>`;

/* ---------- la table ---------- */
export function createTable(root, opts) {
  const me = opts.me;
  let T = null, mine = null, prev = null, sig = '', pre = null, ringKey = '', ringTimer = null, preTimer = null, raiseTo = 0, destroyed = false, autoShown = -1;
  root.innerHTML = `<div class="pk">
    <div class="pk-bar">
      <button class="pk-tool pk-exit" data-pk="exit" title="${opts.practice ? 'Quitter l’entraînement' : 'Retour'}" aria-label="${opts.practice ? 'Quitter l’entraînement' : 'Retour au site'}"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
      <div class="pk-phases" id="pkPhases">${PHASES.map(([k, l]) => `<span data-ph="${k}">${l}</span>`).join('')}</div>
      <div class="pk-info" id="pkInfo"></div>
      <div class="pk-tools">
        <button class="pk-tool" data-pk="history" title="Historique des mains" aria-label="Historique des mains"><svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2"/></svg></button>
        <button class="pk-tool" data-pk="replay" title="Revoir le dernier coup" aria-label="Revoir le dernier coup"><svg viewBox="0 0 24 24"><path d="M5 4v16l13-8z"/></svg></button>
        <button class="pk-tool" data-pk="chat" title="Chat de la table" aria-label="Chat de la table"><svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg></button>
        <button class="pk-tool" data-pk="settings" title="Réglages" aria-label="Réglages"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button>
        <button class="pk-tool" data-pk="sound" title="Son" aria-label="Couper ou remettre le son" id="pkSound"></button>
      </div>
    </div>
    <div class="pk-stage"><div class="pk-table" id="pkTable">
      <div class="pk-rail"><div class="pk-felt"><img class="pk-logo" src="logo.webp" alt=""></div></div>
      <div class="pk-gege" id="pkGege">${GEGE}<span class="bubble" id="pkBubble">Faites vos jeux.</span></div>
      <div class="pk-board" id="pkBoard">${[0, 1, 2, 3, 4].map(i => `<div class="slot" data-i="${i}">${cardHTML(null)}</div>`).join('')}</div>
      <div class="pk-pots" id="pkPots"></div>
      <div class="pk-dbtn" id="pkDbtn">D</div>
      <div id="pkSeats"></div>
      <div class="pk-fx" id="pkFx"></div>
      <div class="pk-banner" id="pkBanner" hidden></div>
      <div class="pk-show" id="pkShow" hidden></div>
    </div></div>
    <div class="pk-dock"><div class="pk-hero" id="pkHero"></div><div class="pk-act" id="pkAct"></div></div>
    <div class="pk-foot">
      <div class="reacts">${['🍅', '🔥', '🦆', '🤡', '💸', '👏'].map(e => `<button data-pkreact="${e}" aria-label="Réaction ${e}">${e}</button>`).join('')}</div>
      <details class="pk-log"><summary>Journal de la table</summary><div id="pkLog"></div></details>
    </div>
  </div>`;
  const $ = s => root.querySelector(s);
  const tableEl = $('#pkTable'), fx = $('#pkFx');
  const soundBtn = () => { $('#pkSound').innerHTML = settings.sfx ? '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6"/></svg>'; };
  soundBtn();

  /* ---- géométrie : moi en bas, les autres autour de l'ovale ---- */
  const portrait = () => tableEl.clientWidth < tableEl.clientHeight;
  // Téléphone (table en hauteur) : places fixes en U autour du board, pour qu'aucun siège ne le cache.
  const PORTRAIT_SLOTS = (() => {
    const LL = [13, 77], UL = [13, 26], UR = [87, 26], LR = [87, 77], T = x => [x, 9];
    return { 1: [T(50)], 2: [UL, UR], 3: [UL, T(50), UR], 4: [LL, UL, UR, LR], 5: [LL, UL, T(50), UR, LR],
      6: [LL, UL, T(30), T(70), UR, LR], 7: [LL, UL, T(25), T(50), T(75), UR, LR], 8: [[30, 89], LL, UL, T(25), T(50), T(75), UR, LR] };
  })();
  function spots(n, myIdx) {
    const P = portrait(), out = [];
    if (P && n >= 2 && n <= 9) {
      const slots = PORTRAIT_SLOTS[n - 1];
      for (let i = 0; i < n; i++) {
        const k = (i - myIdx + n) % n;
        if (k === 0) { out.push({ x: 50, y: 91, bx: 50, by: 76, dx: 60, dy: 78 }); continue; }
        const [x, y] = slots[k - 1];
        let bx, by;
        if (y < 20) { bx = x; by = y + 17; } else if (x < 50) { bx = x + 21; by = y + 5; } else { bx = x - 21; by = y + 5; }
        if (y > 85) { bx = x; by = y - 15; }
        out.push({ x, y, bx, by, dx: bx + (x < 50 ? 9 : -9), dy: by + (y < 20 ? 0 : 6) });
      }
      return out;
    }
    const rx = 45, ry = 39;
    for (let i = 0; i < n; i++) {
      const k = (i - myIdx + n) % n, a = Math.PI / 2 + k * 2 * Math.PI / n;
      const x = 50 + rx * Math.cos(a), y = 50 + ry * Math.sin(a);
      const vx = x - 50, vy = y - 50, L = Math.hypot(vx, vy) || 1;
      out.push({ x, y, bx: 50 + vx * 0.56, by: 50 + vy * 0.56, dx: 50 + vx * 0.66 - vy / L * 8, dy: 50 + vy * 0.66 + vx / L * 8 });
    }
    return out;
  }
  const name = s => opts.nameOf(s), photo = s => opts.photoOf(s);
  const ini = s => (name(s)[0] || '?').toUpperCase();

  function buildSeats(t) {
    const n = t.seats.length, myIdx = Math.max(0, t.seats.indexOf(me)), sp = spots(n, myIdx);
    $('#pkSeats').innerHTML = t.seats.map((s, i) => {
      const u = photo(s);
      return `<div class="pk-seat ${s === me ? 'me' : ''}" data-slot="${esc(s)}" style="left:${sp[i].x}%;top:${sp[i].y}%">
        <span class="say" hidden></span>
        <div class="pk-hole"></div>
        <div class="pk-av"><svg class="ring" viewBox="0 0 100 100"><circle cx="50" cy="50" r="47"/></svg><span class="face" style="${u ? `background-image:url('${u}')` : ''}">${u ? '' : esc(ini(s))}</span><span class="badge" hidden></span></div>
        <div class="pk-plate"><b>${esc(name(s))}</b><span class="stk"></span></div>
        <span class="pk-status" hidden></span>
      </div>
      <div class="pk-bet" data-bet="${esc(s)}" style="left:${sp[i].bx}%;top:${sp[i].by}%" hidden></div>`;
    }).join('');
    sp.forEach((p, i) => { const el = seatEl(t.seats[i]); el._spot = p; });
  }
  const seatEl = s => root.querySelector(`.pk-seat[data-slot="${CSS.escape(s)}"]`);
  const betEl = s => root.querySelector(`.pk-bet[data-bet="${CSS.escape(s)}"]`);

  /* ---- animations (couche fx, jamais bloquantes) ---- */
  function center(el) { const r = el.getBoundingClientRect(), R = tableEl.getBoundingClientRect(); return { x: r.left - R.left + r.width / 2, y: r.top - R.top + r.height / 2 }; }
  function fly(html, from, to, { dur = 420, delay = 0, cls = '' } = {}) {
    if (!settings.anim || !from || !to) return;
    const a = center(from), b = center(to), el = document.createElement('div');
    el.className = 'fly-it ' + cls; el.innerHTML = html; el.style.left = a.x + 'px'; el.style.top = a.y + 'px'; fx.appendChild(el);
    const anim = el.animate([{ transform: 'translate(-50%,-50%) scale(.9)', opacity: 1 }, { transform: `translate(calc(-50% + ${b.x - a.x}px), calc(-50% + ${b.y - a.y}px)) scale(1)`, opacity: 1 }],
      { duration: dur, delay, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'forwards' });
    anim.onfinish = () => el.remove(); setTimeout(() => el.remove(), dur + delay + 200);
  }

  /* ---- mise à jour ---- */
  function update(t, myCards) {
    if (destroyed) return;
    T = t; mine = myCards || null;
    const h = t.hand || {};
    const s2 = t.seats.join(',') + '|' + portrait();
    if (s2 !== sig) { sig = s2; buildSeats(t); prev = null; }
    const p = prev; const ph = p && p.hand || {};
    const newHand = !p || p.handNo !== t.handNo;

    // pré-actions : invalidées à chaque nouvelle rue / main
    if (pre && (newHand || ph.phase !== h.phase)) pre = null;

    /* -- animations d'événements, calculées sur l'ancien et le nouvel état -- */
    if (p && settings.anim) {
      if (!newHand) {
        const potEl = $('#pkPots');
        // mises qui partent au pot (fin de rue)
        if ((ph.board || []).length < (h.board || []).length || (h.result && !ph.result)) {
          Object.entries(ph.bets || {}).forEach(([s, v]) => { if (v > 0) { const b = betEl(s); if (b) fly(chipsHTML(v), b, potEl, { dur: 380 }); } });
          if (Object.values(ph.bets || {}).some(v => v > 0)) sfx('chips');
        }
        // nouvelles mises : jetons qui glissent vers le centre
        Object.entries(h.bets || {}).forEach(([s, v]) => { if (v > ((ph.bets || {})[s] || 0)) { const se = seatEl(s), b = betEl(s); if (se && b) { fly(chipsHTML(v), se.querySelector('.pk-av'), b, { dur: 360 }); sfx('chip'); } } });
        // statut joué
        Object.entries(h.last || {}).forEach(([s, v]) => { if ((ph.last || {})[s] !== v) { if (v === 'Check') sfx('check'); if (v === 'Fold') sfx('fold'); const se = seatEl(s); if (se) { se.classList.remove('acted'); void se.offsetWidth; se.classList.add('acted'); if (v === 'All-in') { se.classList.remove('allinfx'); void se.offsetWidth; se.classList.add('allinfx'); } } } });
        // gains : le pot glisse vers le(s) gagnant(s)
        if (h.result && !ph.result) {
          const potEl2 = $('#pkPots');
          h.result.winners.forEach((w, i) => { const se = seatEl(w.p); if (se) fly(chipsHTML(w.a), potEl2, se.querySelector('.pk-av'), { dur: 650, delay: 420 + i * 140, cls: 'big' }); });
          setTimeout(() => sfx('win'), 450);
        }
      }
    }

    renderBar(t, h); renderBoard(h, ph, newHand); renderPots(t, h); renderSeats(t, h, newHand); renderHero(t, h); renderActions(t, h); renderLog(t);
    renderBanner(t, h); renderShow(t, h);
    if (t.gege && (!p || !p.gege || p.gege.at !== t.gege.at)) { const b = $('#pkBubble'); b.textContent = cleanNames(t.gege.line); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
    else if (!p && t.gege) $('#pkBubble').textContent = cleanNames(t.gege.line);

    // c'est à moi : son + pré-action éventuelle
    if (h.toAct === me && !h.need && (!p || ph.toAct !== me || newHand)) {
      sfx('turn');
      if (pre) { clearTimeout(preTimer); const P = pre; preTimer = setTimeout(() => runPre(P), 380); }
    }
    // victoire sans abattage : montrer automatiquement si demandé
    if (settings.autoShow && h.phase === 'done' && h.result && !Object.keys(h.shown || {}).length && h.result.winners.some(w => w.p === me) && autoShown !== t.handNo && !opts.practice) { autoShown = t.handNo; opts.show && opts.show(); }
    prev = JSON.parse(JSON.stringify(t));
  }
  const cleanNames = line => String(line).replace(/\b[a-z0-9-]{2,}\b/g, m => (T && T.seats.includes(m)) ? name(m) : m);

  function renderBar(t, h) {
    const cur = h.phase === 'done' ? (Object.keys(h.shown || {}).length ? 'showdown' : (h.board || []).length === 5 ? 'river' : (h.board || []).length === 4 ? 'turn' : (h.board || []).length === 3 ? 'flop' : 'preflop') : h.phase;
    root.querySelectorAll('#pkPhases span').forEach(s => { const i = PHASES.findIndex(x => x[0] === s.dataset.ph), j = PHASES.findIndex(x => x[0] === cur); s.classList.toggle('on', i === j); s.classList.toggle('past', i < j); });
    const nextB = Poker.blindsFor((t.handNo || 0) + 1, t.every);
    $('#pkInfo').innerHTML = `Main <b>${t.handNo || 0}</b> · Blindes <b>${h.sb || '–'}/${h.bb || '–'}</b>${nextB.bb !== h.bb ? ` <span class="mute">→ ${nextB.sb}/${nextB.bb} main suivante</span>` : ''}${opts.practice ? ' · <span class="tag gold">Entraînement</span>' : ''}`;
  }
  function renderBoard(h, ph, newHand) {
    const board = h.board || [], before = newHand ? 0 : (ph.board || []).length;
    const win = winningFive(h);
    root.querySelectorAll('#pkBoard .slot').forEach((slot, i) => {
      const c = board[i]; const curC = slot.firstElementChild && slot.firstElementChild.dataset.c;
      if (c !== curC || (!c && !slot.firstElementChild.classList.contains('empty'))) {
        slot.innerHTML = cardHTML(c, c && i >= before && settings.anim ? 'flip' : '');
        const el = slot.firstElementChild; if (c && i >= before) { el.style.animationDelay = ((i - before) * 140) + 'ms'; setTimeout(() => sfx('flip'), (i - before) * 140); }
      }
      slot.firstElementChild.classList.toggle('win', !!(c && win && win.includes(c)));
      slot.firstElementChild.classList.toggle('dim', !!(win && c && !win.includes(c)));
    });
  }
  function winningFive(h) {
    if (!h.result || !h.best5) return null;
    const w = h.result.winners[0] && h.result.winners[0].p; return w && h.best5[w] ? h.best5[w] : null;
  }
  function renderPots(t, h) {
    const pots = Poker.potsOf(h); const total = Object.values(h.contrib || {}).reduce((a, b) => a + b, 0);
    const el = $('#pkPots');
    if (!h.contrib || !total) { el.innerHTML = ''; return; }
    if (!pots.length) { el.innerHTML = `<span class="pot">${chipsHTML(total)}<b>${fmt(total)}</b><small>Pot</small></span>`; return; }
    el.innerHTML = (pots.length ? pots.map((x, i) => `<span class="pot ${i ? 'side' : ''}">${chipsHTML(x.amt)}<b>${fmt(x.amt)}</b><small>${i ? 'Pot annexe' + (pots.length > 2 ? ' ' + i : '') : pots.length > 1 ? 'Pot principal' : 'Pot'}</small></span>`).join('') : '')
      + (pots.length === 1 && pots[0].amt === total ? '' : `<span class="total">Total ${fmt(total)}</span>`);
  }
  function renderSeats(t, h, newHand) {
    const says = (opts.says && opts.says()) || {};
    const win = winningFive(h), winners = h.result ? h.result.winners.map(w => w.p) : [];
    const origin = $('#pkGege');
    t.seats.forEach((s, i) => {
      const se = seatEl(s); if (!se) return;
      const inH = (h.players || []).includes(s), folded = !!(h.folded || {})[s], out = (t.stacks[s] || 0) <= 0 && !inH;
      se.classList.toggle('turn', h.toAct === s && !h.need);
      se.classList.toggle('fold', folded); se.classList.toggle('out', out); se.classList.toggle('winner', winners.includes(s));
      se.querySelector('.stk').textContent = out ? 'Éliminé' : fmt(t.stacks[s]);
      // statut
      const st = se.querySelector('.pk-status'); const last = (h.last || {})[s];
      const label = out ? '' : h.players && !inH ? 'Prochaine main' : h.result && winners.includes(s) ? 'Gagne ' + fmt(h.result.winners.find(w => w.p === s).a) : last ? STATUS_FR[last] || last : '';
      st.hidden = !label; st.textContent = label; st.className = 'pk-status ' + (last ? 'st-' + last.toLowerCase().replace(/[^a-z]/g, '') : '') + (h.result && winners.includes(s) ? ' st-win' : '');
      // badges : champion / challenger / time bank
      const bd = se.querySelector('.badge');
      const bText = s === t.champion ? 'Prime' : s === t.challenger ? 'Challenger' : '';
      bd.hidden = !bText; bd.textContent = bText; bd.className = 'badge ' + (s === t.champion ? 'gold' : 'red');
      // cartes privées
      const hole = se.querySelector('.pk-hole'); const shown = (h.shown || {})[s];
      let html = '';
      if (inH && !folded) {
        if (shown) html = shown.map(c => cardHTML(c, 'sm' + (win && win.includes(c) ? ' win' : ''))).join('');
        else if (s === me && mine) html = mine.map(c => cardHTML(c, 'sm mine')).join('');
        else html = backHTML('sm') + backHTML('sm');
      }
      const key = html + '|' + t.handNo;
      if (hole._key !== key) {
        hole.innerHTML = html; hole._key = key;
        if (newHand && inH && settings.anim && origin) {
          const a = center(origin), b = center(hole);
          [...hole.children].forEach((c, k) => { c.style.setProperty('--dx', (a.x - b.x) + 'px'); c.style.setProperty('--dy', (a.y - b.y) + 'px'); c.classList.add('deal'); c.style.animationDelay = (i * 70 + k * 70 * t.seats.length) + 'ms'; });
          setTimeout(() => sfx('card'), i * 70);
        }
      }
      // mise devant le joueur
      const b = betEl(s); const v = (h.bets || {})[s] || 0;
      b.hidden = !v || !!h.result; if (v) b.innerHTML = chipsHTML(v) + `<b>${fmt(v)}</b>`;
      // bulle de chat
      const sy = se.querySelector('.say'); const m = says[s];
      if (m && Date.now() - m.at < 6000) { sy.hidden = false; sy.textContent = m.text; } else sy.hidden = true;
      // anneau du temps restant
      if (h.toAct === s && !h.need) setRing(se, t, h); else { const r = se.querySelector('.ring'); r.classList.remove('run', 'bank'); }
    });
    // bouton dealer
    const db = $('#pkDbtn'); const bs = t.button && seatEl(t.button);
    if (bs && bs._spot) { db.hidden = false; db.style.left = bs._spot.dx + '%'; db.style.top = bs._spot.dy + '%'; } else db.hidden = true;
  }
  function setRing(se, t, h) {
    const r = se.querySelector('.ring'); const base = t.turnMs || 30000, bank = ((t.bank || {})[h.toAct] ?? 60000);
    const elapsed = Date.now() - (h.turnAt || Date.now()); const key = h.toAct + '|' + h.turnAt + '|' + (elapsed > base ? 'b' : 'a');
    if (ringKey === key && r.classList.contains('run')) return; ringKey = key;
    r.classList.remove('run', 'bank'); void r.getBoundingClientRect();
    clearTimeout(ringTimer);
    if (elapsed < base) {
      r.style.animationDuration = base + 'ms'; r.style.animationDelay = (-elapsed) + 'ms'; r.classList.add('run');
      ringTimer = setTimeout(() => T && update(T, mine), base - elapsed + 30);
    } else {
      r.style.animationDuration = Math.max(1, bank) + 'ms'; r.style.animationDelay = (-(elapsed - base)) + 'ms'; r.classList.add('run', 'bank');
    }
  }
  function renderHero(t, h) {
    const el = $('#pkHero'); const inH = (h.players || []).includes(me);
    if (!t.seats.includes(me)) {
      el.innerHTML = opts.practice ? '' : t.seats.length >= 9 ? `<div class="spect"><b>Table pleine</b> · tu mates, les cartes restent cachées.</div>`
        : `<div class="pk-join"><button class="btn pk-joinbtn" data-pk="join">Rejoindre la partie</button><span>Tu prends ton siège maintenant avec ${fmt(t.startStack || 1000)} jetons, et tu joues dès la main suivante.</span></div>`;
      return; }
    if (!inH || !mine) { el.innerHTML = (t.stacks[me] || 0) <= 0 ? '<div class="spect">Éliminé. Reste pour chambrer.</div>' : (h.players && !inH ? '<div class="pk-join seated"><b>Tu es assis.</b><span>Tu joues dès la prochaine main.</span></div>' : ''); return; }
    const folded = (h.folded || {})[me]; const board = h.board || [];
    const bc = board.length >= 3 ? Poker.bestCards(mine.concat(board)) : null;
    const handName = bc ? Poker.handName(bc.score) : (mine[0][0] === mine[1][0] ? 'Paire servie' : (mine[0][1] === mine[1][1] ? 'Assorties' : 'Main de départ'));
    const win = winningFive(h);
    el.innerHTML = `<div class="pk-myhand ${folded ? 'folded' : ''}">${mine.map(c => cardHTML(c, 'lg' + (win && win.includes(c) ? ' win' : ''))).join('')}
      <div class="hn"><small>${folded ? 'Couché' : 'Ta main'}</small><b>${esc(handName)}</b>${bc && !folded ? `<span>${bc.five.map(c => (c[0] === 'T' ? '10' : c[0]) + SUIT[c[1]]).join(' ')}</span>` : ''}</div></div>`;
  }

  /* ---- actions ---- */
  function ctx(t, h) {
    const myBet = (h.bets || {})[me] || 0, stack = t.stacks[me] || 0, toCall = Math.max(0, (h.currentBet || 0) - myBet);
    const potTotal = Object.values(h.contrib || {}).reduce((a, b) => a + b, 0);
    const minTo = Math.min((h.currentBet || 0) + (h.minRaise || h.bb || 0), myBet + stack), maxTo = myBet + stack;
    const canRaise = !(h.locked || {})[me] && maxTo > (h.currentBet || 0) && stack > toCall;
    return { myBet, stack, toCall, potTotal, minTo, maxTo, canRaise };
  }
  function presetTo(c, h, f) { const after = c.potTotal + c.toCall; return Math.max(c.minTo, Math.min(c.maxTo, Math.round(((h.currentBet || 0) + after * f) / (h.bb || 1)) * (h.bb || 1))); }
  function renderActions(t, h) {
    const el = $('#pkAct');
    const inH = (h.players || []).includes(me) && !(h.folded || {})[me] && !(h.allin || {})[me];
    if (!t.seats.includes(me) || !inH || h.result || !h.players) {
      el.innerHTML = h.result && h.result.winners.some(w => w.p === me) && !Object.keys(h.shown || {}).length && !opts.practice
        ? `<div class="pk-wait"><button class="btn" data-pk="show">Montrer mes cartes</button><span class="mute small">Gagné sans abattage. Tu montres ?</span></div>`
        : `<div class="pk-wait mute">${h.result ? 'Prochaine main dans un instant…' : h.toAct ? 'À ' + esc(name(h.toAct)) + ' de parler' : 'Gégé distribue…'}</div>`;
      return;
    }
    const c = ctx(t, h);
    if (h.toAct === me && !h.need) {
      if (!raiseTo || raiseTo < c.minTo || raiseTo > c.maxTo || el.dataset.turn !== h.turnAt + '') raiseTo = presetTo(c, h, 0.5) || c.minTo;
      el.dataset.turn = h.turnAt + '';
      const k = settings.keys; const verb = (h.currentBet || 0) > 0 ? 'Relancer à' : 'Miser';
      el.innerHTML = `<div class="pk-turn">${miniHero(t, h)}
        <div class="pk-main3">
          <button class="pkb fold" data-pk="fold">Fold<kbd>${esc(k.fold.toUpperCase())}</kbd></button>
          <button class="pkb call" data-pk="call">${c.toCall > 0 ? `Suivre <b>${fmt(Math.min(c.toCall, c.stack))}</b>` : 'Check'}<kbd>${esc(k.call.toUpperCase())}</kbd></button>
          <button class="pkb raise" data-pk="raise" ${c.canRaise ? '' : 'disabled'}><span id="pkRaiseLbl">${raiseTo >= c.maxTo ? 'Tapis' : verb} <b>${fmt(raiseTo)}</b></span><kbd>${esc(k.raise.toUpperCase())}</kbd></button>
        </div>
        ${c.canRaise ? `<div class="pk-sizing">
          <div class="presets">
            <button data-size="0.5">½ Pot<kbd>${esc(k.half)}</kbd></button><button data-size="0.75">¾ Pot<kbd>${esc(k.threeq)}</kbd></button><button data-size="1">Pot<kbd>${esc(k.pot)}</kbd></button><button data-size="all">Tapis<kbd>${esc(k.allin.toUpperCase())}</kbd></button>
          </div>
          <div class="slide"><input type="range" id="pkRange" min="${c.minTo}" max="${c.maxTo}" step="1" value="${raiseTo}" aria-label="Montant de la mise"><input type="number" id="pkAmount" min="${c.minTo}" max="${c.maxTo}" value="${raiseTo}" inputmode="numeric" aria-label="Montant exact"></div>
        </div>` : (h.locked || {})[me] ? '<p class="small mute">Relance impossible : la relance à tapis précédente était incomplète.</p>' : ''}
        <div class="pk-timer"><i id="pkTimeBar"></i></div>
      </div>`;
      const rg = $('#pkRange'), am = $('#pkAmount');
      const setTo = v => { raiseTo = Math.max(c.minTo, Math.min(c.maxTo, Math.round(+v || c.minTo))); if (rg) rg.value = raiseTo; if (am && document.activeElement !== am) am.value = raiseTo; const l = $('#pkRaiseLbl'); if (l) l.innerHTML = `${raiseTo >= c.maxTo ? 'Tapis' : verb} <b>${fmt(raiseTo)}</b>`; };
      if (rg) rg.oninput = () => setTo(rg.value);
      if (am) { am.oninput = () => { const v = +am.value; if (v >= c.minTo && v <= c.maxTo) setTo(v); }; am.onchange = () => setTo(am.value); }
      el._setTo = setTo; el._ctx = c;
      timeBar(t, h);
    } else {
      // pré-actions
      const opt = [['fold', 'Fold'], ['checkfold', 'Check / Fold']];
      if (c.toCall === 0) opt.push(['check', 'Check']); else opt.push(['call', `Suivre ${fmt(Math.min(c.toCall, c.stack))}`]);
      opt.push(['callany', 'Suivre tout']);
      const preLbl = pre ? (pre.type === 'raise' ? `Relance à ${fmt(pre.to)}` : opt.find(o => o[0] === pre.type)?.[1] || pre.type) : '';
      el.innerHTML = `<div class="pk-pre">${miniHero(t, h)}<div class="pre-head"><span class="mute small">Prépare ton coup</span>${pre ? `<span class="pre-sel">Prévu : <b>${esc(preLbl)}</b> <button data-pk="precancel">Annuler</button></span>` : ''}</div>
        <div class="pre-opts">${opt.map(([k, l]) => `<button class="${pre && pre.type === k ? 'on' : ''}" data-pre="${k}">${esc(l)}</button>`).join('')}
        ${c.canRaise ? `<button class="${pre && pre.type === 'raise' ? 'on' : ''}" data-pre="raise">Relance prévue…</button>` : ''}</div>
        <div class="pre-raise" ${pre && pre.type === 'raise' ? '' : 'hidden'}><input type="number" id="pkPreTo" min="${c.minTo}" max="${c.maxTo}" value="${pre && pre.to || c.minTo}" inputmode="numeric" aria-label="Relance prévue jusqu'à"><span class="small mute">Si personne ne remise d’ici là.</span></div></div>`;
      const pt = $('#pkPreTo'); if (pt) pt.onchange = () => { if (pre && pre.type === 'raise') { pre.to = Math.max(c.minTo, Math.min(c.maxTo, Math.round(+pt.value || c.minTo))); pt.value = pre.to; renderActions(T, T.hand); } };
    }
  }
  function miniHero(t, h) {
    if (!mine) return ''; const board = h.board || []; const bc = board.length >= 3 ? Poker.bestCards(mine.concat(board)) : null;
    return `<div class="mini-hero">${mine.map(c => cardHTML(c, 'xs')).join('')}<b>${esc(bc ? Poker.handName(bc.score) : 'Ta main')}</b><span>Tapis ${fmt(t.stacks[me])}</span></div>`;
  }
  function timeBar(t, h) {
    const b = $('#pkTimeBar'); if (!b) return; const base = t.turnMs || 30000, bank = ((t.bank || {})[me] ?? 60000);
    const total = base + bank, el = Date.now() - (h.turnAt || Date.now());
    b.style.animation = 'none'; void b.offsetWidth;
    b.style.animation = `tbar ${total}ms linear ${-el}ms forwards`;
    b.parentElement.dataset.bank = Math.round(bank / 1000);
  }
  async function send(a, extra = {}) {
    if (!T) return false;
    const ok = await opts.act(a, Object.assign({ seq: T.seq }, extra));
    return ok;
  }
  function runPre(P) {
    if (!T || pre !== P) return; const h = T.hand || {}; if (h.toAct !== me) return;
    const c = ctx(T, h); pre = null;
    const cancel = msg => { opts.toast && opts.toast(msg); renderActions(T, h); };
    if (P.type === 'fold') return send('fold');
    if (P.type === 'checkfold') return send(c.toCall === 0 ? 'check' : 'fold');
    if (P.type === 'check') return c.toCall === 0 ? send('check') : cancel('Quelqu’un a misé : ton check prévu est annulé.');
    if (P.type === 'call') { if (c.toCall === 0) return send('check'); return c.toCall === P.amt ? send('call') : cancel(`La mise a changé (${fmt(c.toCall)} à suivre) : action prévue annulée.`); }
    if (P.type === 'callany') return send(c.toCall === 0 ? 'check' : 'call');
    if (P.type === 'raise') { if ((h.currentBet || 0) !== P.base || P.to < c.minTo || P.to > c.maxTo || !c.canRaise) return cancel('La situation a changé : relance prévue annulée.'); return send('raise', { amount: P.to }); }
  }

  function renderLog(t) {
    const el = $('#pkLog'); const lines = (t.log || []).slice().reverse();
    el.innerHTML = lines.map(l => { const x = esc(cleanNames(l)); return /^Gégé :/.test(l) ? `<b>${x}</b>` : x; }).join('<br>');
  }
  /* Grand affichage des cartes au centre : tapis suivi, abattage, ou cartes montrées */
  let showKey = '';
  function renderShow(t, h) {
    const el = $('#pkShow');
    const shown = Object.entries(h.shown || {}).filter(([p]) => (h.players || []).includes(p) && !(h.folded || {})[p]);
    const on = shown.length > 0 && (h.runout || h.result || h.phase === 'showdown');
    if (!on) { el.hidden = true; showKey = ''; tableEl.classList.remove('showing'); return; }
    const board = h.board || [];
    const winners = h.result ? h.result.winners.map(w => w.p) : [];
    const win = winningFive(h);
    const key = JSON.stringify([shown, board, winners, t.handNo]);
    if (key === showKey) return;
    const first = !showKey; const prevBoard = first ? 0 : (JSON.parse(showKey)[1] || []).length; showKey = key;
    const label = h.result ? (winners.length > 1 ? 'Partage du pot' : (shown.length === 1 && !h.runout && Object.keys(h.best5 || {}).length === 0 ? 'Il montre' : 'Abattage')) : 'Tapis !';
    const handOf = cs => { if (board.length >= 3) return Poker.handName(Poker.bestCards(cs.concat(board)).score); if (cs[0][0] === cs[1][0]) return 'Paire servie'; const R = '23456789TJQKA', hi = R.indexOf(cs[0][0]) > R.indexOf(cs[1][0]) ? cs[0][0] : cs[1][0]; return 'Hauteur ' + (hi === 'T' ? '10' : hi); };
    el.innerHTML = `<div class="sh-label ${h.result ? '' : 'hot'}">${esc(label)}</div>
      <div class="sh-row">${shown.map(([p, cs], i) => {
        const u = photo(p), w = winners.includes(p);
        const amt = w ? h.result.winners.find(x => x.p === p).a : 0;
        return `<div class="sh-p ${w ? 'win' : h.result ? 'lose' : ''}"><div class="sh-who"><span class="av" style="${u ? `background-image:url('${u}')` : ''}">${u ? '' : esc(ini(p))}</span><b>${esc(name(p))}</b></div>
          <div class="sh-cards">${cs.map((c, k) => cardHTML(c, 'show' + (first ? ' flip' : '') + (w && h.best5 && h.best5[p] && h.best5[p].includes(c) ? ' win' : ''))).join('')}</div>
          <div class="sh-hand">${esc(handOf(cs))}${w ? ` <em>+${fmt(amt)}</em>` : ''}</div></div>`;
      }).join('')}</div>
      <div class="sh-board">${[0, 1, 2, 3, 4].map(i => cardHTML(board[i], 'md' + (board[i] && i >= prevBoard && !first ? ' flip' : '') + (board[i] && win ? (win.includes(board[i]) ? ' win' : ' dim') : ''))).join('')}</div>`;
    el.querySelectorAll('.sh-cards .pc.flip').forEach((c, i) => { c.style.animationDelay = (i * 120) + 'ms'; });
    el.hidden = false; tableEl.classList.add('showing');
    if (first) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); shown.forEach((_, i) => setTimeout(() => sfx('flip'), i * 240)); }
  }
  function renderBanner(t, h) {
    const b = $('#pkBanner');
    if (h.result) {
      const w = h.result.winners[0]; const hn = w.hand ? ' · ' + w.hand : '';
      b.hidden = false; b.innerHTML = `<b>${esc(name(w.p))}</b> remporte ${fmt(w.a)}${esc(hn)}${h.result.winners.length > 1 ? ` <small>(+${h.result.winners.length - 1} partage)</small>` : ''}`;
    } else b.hidden = true;
  }

  /* ---- clics & clavier ---- */
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-pk],[data-pre],[data-size],[data-pkreact]'); if (!b) return;
    ac();
    if (b.dataset.pkreact) { opts.react && opts.react(b.dataset.pkreact); return; }
    const el = $('#pkAct');
    if (b.dataset.size) { const c = el._ctx; if (!c) return; el._setTo(b.dataset.size === 'all' ? c.maxTo : presetTo(c, T.hand, +b.dataset.size)); return; }
    if (b.dataset.pre) {
      const h = T.hand, c = ctx(T, h), k = b.dataset.pre;
      if (pre && pre.type === k && k !== 'raise') pre = null;
      else if (k === 'call') pre = { type: 'call', amt: c.toCall };
      else if (k === 'raise') pre = pre && pre.type === 'raise' ? null : { type: 'raise', to: c.minTo, base: h.currentBet || 0 };
      else pre = { type: k };
      renderActions(T, h); return;
    }
    const a = b.dataset.pk;
    if (a === 'precancel') { pre = null; renderActions(T, T.hand); return; }
    if (a === 'fold' || a === 'call') { const c = ctx(T, T.hand); b.disabled = true; send(a === 'call' && c.toCall === 0 ? 'check' : a).finally(() => { b.disabled = false; }); return; }
    if (a === 'raise') { b.disabled = true; send(raiseTo >= ctx(T, T.hand).maxTo ? 'allin' : 'raise', { amount: raiseTo }).finally(() => { b.disabled = false; }); return; }
    if (a === 'exit') { opts.onExit && opts.onExit(); return; }
    if (a === 'show') { b.disabled = true; opts.show && opts.show(); return; }
    if (a === 'join') { b.disabled = true; b.textContent = 'Gégé t’installe…'; Promise.resolve(opts.join && opts.join()).then(ok => { if (ok === false) { b.disabled = false; b.textContent = 'Rejoindre la partie'; } }); return; }
    if (a === 'history') return openHistory();
    if (a === 'replay') return openReplay((T.history || []).slice(-1)[0]);
    if (a === 'settings') return openSettings();
    if (a === 'sound') { settings.sfx = !settings.sfx; saveSettings(); soundBtn(); if (settings.sfx) sfx('chip'); return; }
    if (a === 'chat') { opts.onChat && opts.onChat(); return; }
  });
  const onKey = e => {
    if (!T || e.metaKey || e.ctrlKey || e.altKey) return; if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement && document.activeElement.tagName)) return;
    const h = T.hand || {}; if (h.toAct !== me || h.need) return; const k = e.key.toLowerCase(), K = settings.keys; const el = $('#pkAct');
    const click = sel => { const b = el.querySelector(sel); if (b && !b.disabled) { e.preventDefault(); b.click(); } };
    if (k === K.fold) click('[data-pk="fold"]'); else if (k === K.call) click('[data-pk="call"]'); else if (k === K.raise) click('[data-pk="raise"]');
    else if (k === K.allin) click('[data-size="all"]'); else if (k === K.half) click('[data-size="0.5"]'); else if (k === K.threeq) click('[data-size="0.75"]'); else if (k === K.pot) click('[data-size="1"]');
  };
  document.addEventListener('keydown', onKey);
  const ro = new ResizeObserver(() => { if (T) { const s2 = T.seats.join(',') + '|' + portrait(); if (s2 !== sig) update(T, mine); } }); ro.observe(tableEl);

  /* ---- modales : historique, replay, réglages ---- */
  function modal(html, cls = '') {
    let m = document.getElementById('pkModal');
    if (!m) { m = document.createElement('div'); m.id = 'pkModal'; m.className = 'pk-modal'; document.body.appendChild(m); m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) close(); }); }
    m.innerHTML = `<div class="pk-sheet ${cls}"><button class="x" data-close aria-label="Fermer">×</button>${html}</div>`; m.hidden = false; return m;
  }
  function close() { const m = document.getElementById('pkModal'); if (m) { m.hidden = true; m.innerHTML = ''; clearInterval(replayTimer); } }
  function openHistory() {
    const H = (T.history || []).slice().reverse();
    modal(`<h2>Historique des mains</h2>${H.length ? `<div class="hist">${H.map((x, i) => {
      const w = x.result && x.result.winners[0];
      return `<button class="hrow" data-hi="${H.length - 1 - i}"><span class="hno">#${x.no}</span><span class="hb">${(x.board || []).map(c => cardHTML(c, 'xs')).join('') || '<span class="mute small">Pas de flop</span>'}</span><span class="hw">${w ? `<b>${esc(name(w.p))}</b> +${fmt(w.a)}${w.hand ? ' · ' + esc(w.hand) : ''}` : ''}</span><span class="hplay">▶</span></button>`;
    }).join('')}</div>` : '<p class="mute">Aucune main terminée pour l’instant.</p>'}`);
    document.querySelectorAll('#pkModal [data-hi]').forEach(b => b.onclick = () => openReplay((T.history || [])[+b.dataset.hi]));
  }
  let replayTimer = null;
  function openReplay(hand) {
    if (!hand) { opts.toast && opts.toast('Aucune main à revoir pour l’instant.'); return; }
    const steps = hand.actions || [];
    modal(`<h2>Replay · main #${hand.no}</h2><p class="mute small">Blindes ${hand.sb}/${hand.bb}</p>
      <div class="rp-board" id="rpBoard">${[0, 1, 2, 3, 4].map(() => cardHTML(null, 'md')).join('')}</div>
      <div class="rp-players">${hand.players.map(p => `<div class="rp-p" data-rp="${esc(p)}"><span class="av" style="${photo(p) ? `background-image:url('${photo(p)}')` : ''}">${photo(p) ? '' : esc(ini(p))}</span><b>${esc(name(p))}</b><span class="rp-cards">${(hand.shown || {})[p] ? '' : backHTML('xs') + backHTML('xs')}</span><span class="rp-st"></span><span class="rp-stack">${fmt((hand.start || {})[p])}</span></div>`).join('')}</div>
      <div class="rp-line" id="rpLine">Distribution…</div>
      <div class="row" style="justify-content:center;margin-top:12px"><button class="btn ghost sm" id="rpRestart">Recommencer</button><button class="btn sm" id="rpPause">Pause</button></div>`, 'wide');
    let i = 0, paused = false; const stacks = Object.assign({}, hand.start || {});
    const line = $$('#rpLine'), boardEl = $$('#rpBoard');
    function $$(s) { return document.querySelector('#pkModal ' + s); }
    function stepOnce() {
      if (i >= steps.length) {
        const w = hand.result && hand.result.winners || [];
        Object.entries(hand.shown || {}).forEach(([p, cs]) => { const r = $$(`[data-rp="${CSS.escape(p)}"] .rp-cards`); if (r) r.innerHTML = cs.map(c => cardHTML(c, 'xs' + (hand.best5 && hand.best5[w[0] && w[0].p] && hand.best5[w[0].p].includes(c) ? ' win' : ''))).join(''); });
        w.forEach(x => { const r = $$(`[data-rp="${CSS.escape(x.p)}"]`); if (r) { r.classList.add('win'); r.querySelector('.rp-stack').textContent = fmt((hand.end || {})[x.p]); } });
        line.innerHTML = w.map(x => `<b>${esc(name(x.p))}</b> ramasse ${fmt(x.a)}${x.hand ? ' avec ' + esc(x.hand) : ''}`).join(' · ') || 'Fin de la main';
        clearInterval(replayTimer); sfx('win'); return;
      }
      const s = steps[i++];
      if (s.p === 'gege') { const b = s.board || []; boardEl.innerHTML = [0, 1, 2, 3, 4].map(k => cardHTML(b[k], 'md' + (k >= (b.length === 3 ? 0 : b.length - 1) && b[k] ? ' flip' : ''))).join(''); line.innerHTML = `<b>${({ flop: 'Flop', turn: 'Turn', river: 'River' })[s.a] || s.a}</b>`; sfx('flip'); document.querySelectorAll('#pkModal .rp-st').forEach(e => e.textContent = ''); return; }
      const r = $$(`[data-rp="${CSS.escape(s.p)}"]`);
      const lbl = s.a === 'sb' ? 'Petite blinde' : s.a === 'bb' ? 'Grosse blinde' : STATUS_FR[s.a] || s.a;
      if (r) { r.querySelector('.rp-st').textContent = lbl + (s.amt ? ' ' + fmt(s.amt) : ''); r.classList.toggle('folded', s.a === 'Fold'); r.classList.remove('pulse'); void r.offsetWidth; r.classList.add('pulse'); }
      line.innerHTML = `<b>${esc(name(s.p))}</b> · ${esc(lbl)}${s.amt ? ' ' + fmt(s.amt) : ''}`;
      sfx(s.a === 'Fold' ? 'fold' : s.a === 'Check' ? 'check' : 'chip');
    }
    const start = () => { clearInterval(replayTimer); replayTimer = setInterval(() => { if (!paused) stepOnce(); }, 900); };
    $$('#rpPause').onclick = e => { paused = !paused; e.target.textContent = paused ? 'Lecture' : 'Pause'; };
    $$('#rpRestart').onclick = () => openReplay(hand);
    start();
  }
  function openSettings() {
    const K = settings.keys; const keyRow = (k, l) => `<label class="kset"><span>${l}</span><input data-key="${k}" maxlength="1" value="${esc(K[k])}"></label>`;
    modal(`<h2>Réglages de la table</h2>
      <div class="sets">
        <label class="sw"><input type="checkbox" data-set="sfx" ${settings.sfx ? 'checked' : ''}><span>Bruitages (cartes, jetons)</span></label>
        <label class="sw"><input type="checkbox" data-set="ambience" ${settings.ambience ? 'checked' : ''}><span>Ambiance feutrée du club</span></label>
        <label class="sw"><input type="checkbox" data-set="music" ${settings.music ? 'checked' : ''}><span>Musique rétro (Miami 85)</span></label>
        <label class="sw"><input type="checkbox" data-set="anim" ${settings.anim ? 'checked' : ''}><span>Animations</span></label>
        <label class="sw"><input type="checkbox" data-set="fourColor" ${settings.fourColor ? 'checked' : ''}><span>Couleurs bien distinctes (♥ rouge, ♦ bleu, ♣ vert, ♠ noir)</span></label>
        <label class="sw"><input type="checkbox" data-set="autoShow" ${settings.autoShow ? 'checked' : ''}><span>Montrer automatiquement mes cartes quand je gagne sans abattage</span></label>
      </div>
      <h3 style="margin-top:18px">Raccourcis clavier</h3>
      <div class="keys">${keyRow('fold', 'Fold')}${keyRow('call', 'Check / Suivre')}${keyRow('raise', 'Miser / Relancer')}${keyRow('allin', 'Tapis')}${keyRow('half', '½ Pot')}${keyRow('threeq', '¾ Pot')}${keyRow('pot', 'Pot')}</div>
      <button class="btn ghost sm" data-resetkeys style="margin-top:10px">Raccourcis par défaut</button>`);
    const m = document.getElementById('pkModal');
    m.querySelectorAll('[data-set]').forEach(i => i.onchange = () => { settings[i.dataset.set] = i.checked; saveSettings(); soundBtn(); if (i.dataset.set === 'fourColor') document.body.classList.toggle('pk4c', i.checked); if (i.dataset.set === 'ambience') setAmbience(i.checked); if (i.dataset.set === 'music') setMusic(i.checked); });
    m.querySelectorAll('[data-key]').forEach(i => i.oninput = () => { const v = i.value.toLowerCase().slice(-1); if (v) { settings.keys[i.dataset.key] = v; i.value = v; saveSettings(); renderActions(T, T.hand || {}); } });
    m.querySelector('[data-resetkeys]').onclick = () => { settings.keys = { ...DEFAULT_KEYS }; saveSettings(); openSettings(); };
  }

  document.body.classList.toggle('pk4c', !!settings.fourColor);
  if (settings.ambience) setAmbience(true);
  if (settings.music) setMusic(true);
  return {
    update,
    refreshSays() { if (T) renderSeats(T, T.hand || {}, false); },
    destroy() { destroyed = true; document.removeEventListener('keydown', onKey); ro.disconnect(); clearTimeout(ringTimer); clearTimeout(preTimer); close(); setAmbience(false); setMusic(false); },
  };
}

/* ---------- mode entraînement : une vraie partie contre 3 bots, en local ---------- */
export function createPractice(root, opts) {
  const BOTS = [['bot-rico', 'Rico'], ['bot-sonny', 'Sonny'], ['bot-lola', 'Lola']];
  const names = Object.fromEntries(BOTS);
  const me = opts.me;
  let t = { status: 'playing', seats: [me, ...BOTS.map(b => b[0])], startStack: 1000, every: 8, handNo: 0, out: [], elimBy: {}, stats: { allins: {}, folds: {} },
    bank: {}, turnMs: 30000, history: [], seq: 0, log: [], gege: { line: 'Entraînement : je distribue pour toi et trois habitués.', at: Date.now() } };
  t.stacks = Object.fromEntries(t.seats.map(s => [s, 1000])); t.seats.forEach(s => t.bank[s] = 60000);
  let deck = null, hole = null, timer = null, dead = false;
  const table = createTable(root, {
    me, practice: true,
    nameOf: s => names[s] || opts.nameOf(s), photoOf: s => names[s] ? '' : opts.photoOf(s),
    act: async (a, extra) => { const r = Poker.act(t, me, a, extra.amount); if (r.err) { opts.toast(r.err); return false; } t = r.t; step(); return true; },
    react: opts.react, says: () => ({}), toast: opts.toast, onExit: opts.onExit, onChat: () => opts.toast('Le chat est réservé aux vraies parties.'),
  });
  const say = line => { t.gege = { line, at: Date.now() }; t.log = (t.log || []).concat('Gégé : ' + line).slice(-14); };
  function deal() { deck = Poker.deck(); const r = Poker.newHand(t, deck); t = r.t; hole = r.hole; if (Math.random() < .3) say(['Cartes mélangées. Concentre-toi.', 'Nouvelle main. Les bots ne bluffent jamais. Ou presque.', 'Allez, on se réveille.'][Math.floor(Math.random() * 3)]); }
  function strength(p) {
    const h = t.hand, cards = hole[p]; const R = '23456789TJQKA';
    if ((h.board || []).length < 3) { const a = R.indexOf(cards[0][0]), b = R.indexOf(cards[1][0]); let s = (a + b) / 24; if (a === b) s += .35 + a / 30; if (cards[0][1] === cards[1][1]) s += .06; return Math.min(1, s); }
    const sc = Poker.best(cards.concat(h.board)); return Math.min(1, sc[0] / 5 + (sc[1] || 0) / 60);
  }
  function botMove(p) {
    const h = t.hand, toCall = Math.max(0, h.currentBet - (h.bets[p] || 0)), stack = t.stacks[p], pot = Object.values(h.contrib).reduce((a, b) => a + b, 0);
    const s = strength(p) + (Math.random() - .5) * .25;
    if (s > .82 && stack > toCall) return Math.random() < .25 ? ['allin'] : ['raise', h.currentBet + Math.max(h.minRaise, Math.round(pot * (.5 + Math.random() * .5)))];
    if (s > .55 && Math.random() < .35 && stack > toCall) return ['raise', h.currentBet + Math.max(h.minRaise, Math.round(pot * .5))];
    if (toCall === 0) return ['check'];
    if (s > .3 || toCall <= h.bb || (toCall < pot * .25 && s > .18)) return ['call'];
    return ['fold'];
  }
  function step() {
    if (dead) return; clearTimeout(timer);
    const h = t.hand;
    table.update(t, hole && hole[me] && (h.players || []).includes(me) ? hole[me] : null);
    if (t.status === 'finished') { say(t.winner === me ? 'Bravo, tu as plumé les habitués.' : `${names[t.winner] || 'Tu'} gagne. On remet ça ?`); table.update(t, null); opts.onEnd && opts.onEnd(t.winner === me); return; }
    if (!h || h.need === 'deal') { timer = setTimeout(() => { deal(); step(); }, h ? 2600 : 400); return; }
    if (h.need) {
      if (Poker.isRunout(h)) { timer = setTimeout(() => { if (!t.hand.runout) { t = Poker.revealAll(t, hole).t; say('TAPIS ! Cartes sur table.'); } else t = Poker.advance(t, deck, hole, true).t; step(); }, h.runout ? 1700 : 600); return; }
      timer = setTimeout(() => { const r = Poker.advance(t, deck, hole); t = r.t; step(); }, 650); return;
    }
    if (h.toAct && h.toAct !== me) {
      timer = setTimeout(() => { const p = t.hand.toAct; const [a, amt] = botMove(p); let r = Poker.act(t, p, a, amt); if (r.err) r = Poker.act(t, p, (t.hand.currentBet - (t.hand.bets[p] || 0)) > 0 ? 'call' : 'check'); if (!r.err) t = r.t; step(); }, 700 + Math.random() * 700);
    }
  }
  step();
  return { destroy() { dead = true; clearTimeout(timer); table.destroy(); } };
}
