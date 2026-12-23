import './scene.js';
import { BODIES, EVENTS } from './bodies.js';
import { PLANETS, distance, fromJulian, lightMinutes, position, toJulian, yearLength } from './kepler.js';

const $ = (selector) => document.querySelector(selector);
const FIRST = toJulian(new Date('1900-01-01T00:00Z'));
const LAST = toJulian(new Date('2050-12-31T00:00Z'));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = { jd: toJulian(new Date()), playing: !calm, speed: 7, chosen: null, event: null, glide: null, stick: 0 };

const scene = $('a-scene');
const ready = (el) => new Promise((done) => (el.hasLoaded ? done() : el.addEventListener('loaded', done, { once: true })));
await ready(scene);
const system = $('#system').components['solar-system'];
const view = $('#view').components['orbit-view'];

if (!scene.renderer?.getContext()) document.body.append('This browser cannot draw 3D.');

// ---------- the date ----------
const longDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const scrub = $('#scrub');
scrub.min = Math.floor(FIRST);
scrub.max = Math.ceil(LAST);
const picker = $('#date input');

function setPlaying(on) {
  state.playing = on;
  $('#play').textContent = on ? 'Pause' : 'Play';
}

/** Any move through time other than an event lets go of the event. */
function leaveEvent() {
  state.event = null;
  state.glide = null;
  system.setSight([]);
  $('#event').hidden = true;
  for (const button of document.querySelectorAll('#marks button')) button.setAttribute('aria-pressed', 'false');
}

scrub.addEventListener('input', () => {
  leaveEvent();
  state.jd = Number(scrub.value) + 0.5;
});
picker.addEventListener('change', () => {
  if (!picker.value) return;
  glideTo(toJulian(new Date(`${picker.value}T12:00Z`)));
});
// Clicking the words opens the calendar. Older browsers fall back to typing.
$('#date').addEventListener('click', () => picker.showPicker?.());

$('#play').addEventListener('click', () => {
  if (!state.playing) leaveEvent();
  setPlaying(!state.playing);
});
$('#speed').addEventListener('change', (e) => {
  state.speed = Number(e.target.value);
  leaveEvent();
  setPlaying(true);
});
$('#today').addEventListener('click', () => glideTo(toJulian(new Date())));

/** Run the planets to a date over a few seconds, so you see them arrive. */
function glideTo(jd, event = null) {
  leaveEvent();
  setPlaying(false);
  const days = Math.abs(jd - state.jd);
  state.glide = { from: state.jd, to: jd, t: 0, seconds: calm ? 0.01 : Math.min(4.2, 1.2 + Math.log10(1 + days) * 0.7), event };
}

// ---------- the dates worth visiting ----------
for (const event of EVENTS) {
  const jd = toJulian(new Date(event.at));
  const item = document.createElement('li');
  item.style.left = `${((jd - FIRST) / (LAST - FIRST)) * 100}%`;
  const button = document.createElement('button');
  button.type = 'button';
  button.innerHTML = `<span>${event.title}</span><time>${event.at.slice(0, 4)}</time>`;
  button.setAttribute('aria-label', `${event.title}, ${event.at.slice(0, 4)}`);
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => {
    choose(null);
    glideTo(jd, event);
    button.setAttribute('aria-pressed', 'true');
  });
  item.append(button);
  $('#marks').append(item);
}

function arrive(event) {
  state.event = event;
  system.setSight(event.sight);
  const box = $('#event');
  box.replaceChildren(Object.assign(document.createElement('b'), { textContent: event.title }), event.text);
  box.hidden = false;
}

// ---------- the planets ----------
for (const name of PLANETS) {
  const button = document.createElement('button');
  button.dataset.name = name;
  button.textContent = name;
  button.style.setProperty('--tone', BODIES[name].colour);
  button.setAttribute('aria-pressed', 'false');
  $('#planets').append(button);
}
$('#planets').addEventListener('click', (e) => {
  if (e.target.dataset.name !== undefined) choose(e.target.dataset.name || null);
});

function choose(name) {
  state.chosen = name;
  system.selected = name;
  view.look(name);
  for (const button of document.querySelectorAll('#planets button')) button.setAttribute('aria-pressed', String((button.dataset.name || null) === name));
  $('#card').hidden = !name;
  if (!name) return;
  $('#card h1').textContent = name;
  $('#card p').textContent = BODIES[name].note;
  fillCard();
}

$('#system').addEventListener('pick', (e) => {
  // The end of a drag is a click too. Only count it if the pointer stayed put.
  if (!scene.is('vr-mode') && view.travel > 6) return;
  choose(e.detail.name === 'Sun' ? null : e.detail.name);
});
addEventListener('keydown', (e) => {
  if (e.target.matches('input, select')) return;
  if (e.key === 'Escape') choose(null);
  if (e.key === ' ' && !e.target.matches('button')) $('#play').click();
});

const au = (v) => `${v.toFixed(2)} AU`;
function ago(minutes) {
  if (minutes < 60) return `${Math.round(minutes)} minutes`;
  return `${Math.floor(minutes / 60)} h ${Math.round(minutes % 60)} min`;
}
function year(days) {
  return days < 700 ? `${Math.round(days)} days` : `${(days / 365.25).toFixed(days < 5000 ? 1 : 0)} years`;
}
function fillCard() {
  const name = state.chosen;
  if (!name) return;
  const rows = [['From the Sun', au(position(name, state.jd).r)]];
  if (name !== 'Earth') {
    const gap = distance('Earth', name, state.jd);
    rows.push(['From Earth', au(gap)], ['Its light left', `${ago(lightMinutes(gap))} ago`]);
  }
  rows.push(['One lap takes', year(yearLength(name))]);
  if (scene.is('vr-mode')) system.facts.userData.write([name, ...rows.map(([term, value]) => `${term.toLowerCase().replace('sun', 'Sun').replace('earth', 'Earth')} ${value}`.replace(/^./, (c) => c.toUpperCase()))]);
  $('#card dl').replaceChildren(
    ...rows.map(([term, value]) => {
      const row = document.createElement('div');
      row.append(Object.assign(document.createElement('dt'), { textContent: term }), Object.assign(document.createElement('dd'), { textContent: value }));
      return row;
    }),
  );
}

// ---------- spacing ----------
$('#stretch').addEventListener('click', (e) => {
  const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  e.currentTarget.setAttribute('aria-pressed', String(on));
  system.wantStretch = on ? 1 : 0;
  // The planet about to be looked at changes size, so aim again once it has settled.
  setTimeout(() => view.look(state.chosen), 900);
});

$('#enter-vr').addEventListener('click', () => scene.enterVR());
navigator.xr?.isSessionSupported('immersive-vr').then((yes) => ($('#enter-vr').hidden = !yes)).catch(() => {});

// ---------- in a headset ----------
// Point and pull the trigger to pick a planet, push the stick sideways to move through time, squeeze to pause.
for (const hand of document.querySelectorAll('.hand')) {
  hand.addEventListener('thumbstickmoved', (e) => {
    if (Math.abs(e.detail.x) > 0.12 && !state.stick) leaveEvent();
    state.stick = Math.abs(e.detail.x) > 0.12 ? e.detail.x : 0;
  });
  hand.addEventListener('gripdown', () => setPlaying(!state.playing));
}

// ---------- every frame ----------
let previous = performance.now();
let written = 0;
function tick(now) {
  const dt = Math.min(0.1, (now - previous) / 1000);
  previous = now;

  if (state.glide) {
    const { glide } = state;
    glide.t = Math.min(1, glide.t + dt / glide.seconds);
    const eased = glide.t < 0.5 ? 4 * glide.t ** 3 : 1 - (-2 * glide.t + 2) ** 3 / 2;
    state.jd = glide.from + (glide.to - glide.from) * eased;
    if (glide.t === 1) {
      state.glide = null;
      if (glide.event) arrive(glide.event);
    }
  } else if (Math.abs(state.stick) > 0.12) {
    // Squared, so a small push is slow enough to land on a day and a full one covers a year a second.
    state.jd = Math.min(LAST, Math.max(FIRST, state.jd + dt * 365 * state.stick * Math.abs(state.stick)));
  } else if (state.playing) {
    state.jd += dt * state.speed;
    if (state.jd > LAST) {
      state.jd = LAST;
      setPlaying(false);
    }
  }
  system.setDate(state.jd);

  // The words only need to keep up with the eye.
  if (now - written > 70) {
    written = now;
    const date = fromJulian(state.jd);
    $('#date span').textContent = longDate.format(date);
    if (document.activeElement !== picker) picker.value = date.toISOString().slice(0, 10);
    if (document.activeElement !== scrub || state.glide || state.playing) scrub.value = Math.floor(state.jd);
    fillCard();
  }
  if (!scene.is('vr-mode')) requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
// A headset has its own frame rate, and the page's stops while it is on.
scene.addEventListener('enter-vr', () => {
  scene.xrSession?.addEventListener('end', () => requestAnimationFrame(tick), { once: true });
  const loop = (now) => {
    if (!scene.is('vr-mode')) return;
    tick(now);
    scene.xrSession?.requestAnimationFrame(() => loop(performance.now()));
  };
  loop(performance.now());
});

if (import.meta.env.DEV) window.orrery = { state, system, view, choose, glideTo };
