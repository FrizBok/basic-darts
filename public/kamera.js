import { boardList, chooseBoard, current, dartName, el, live, play, stayAwake, toast } from './common.js';
import { follow } from './countdown.js';
import { t } from './i18n.js';
import { pad } from './pad.js';
import { ANCHORS, ANCHOR_NAMES, findBoard, homography, project, Tracker, viewAngle } from './vision.js';

const video = document.querySelector('video'), overlay = document.querySelector('canvas'), stage = document.querySelector('.stage');
const panel = document.querySelector('.panel'), padBox = document.querySelector('.pad-box');
const grab = document.createElement('canvas'), g = grab.getContext('2d', { willReadFrequently: true });
let step = 'start', points = null, tracker = null, message = '', drag = -1, lastDart = null, timer;

function frame() {
  const s = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
  const w = Math.round(video.videoWidth * s), h = Math.round(video.videoHeight * s);
  if (grab.width !== w || grab.height !== h) { grab.width = w; grab.height = h; }
  g.drawImage(video, 0, 0, w, h);
  return g.getImageData(0, 0, w, h);
}

async function open() {
  if (!navigator.mediaDevices?.getUserMedia) { say(t('Der Browser gibt die Kamera nur über HTTPS frei. Öffne diese Seite mit https:// am Anfang.')); return; }
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    await video.play();
    step = 'aim'; message = ''; render();
  } catch (e) {
    say(e.name === 'NotAllowedError' ? (/Android/.test(navigator.userAgent) ? t('Der Browser darf die Kamera nicht nutzen. Tippe auf das Zeichen links neben der Adresse, dann auf „Berechtigungen“, und erlaube die Kamera.') : t('Der Browser darf die Kamera nicht nutzen. Erlaube sie in den Einstellungen für diese Website, auf dem iPhone über „aA“ in der Adressleiste.'))
      : e.name === 'NotReadableError' ? t('Eine andere App benutzt gerade die Kamera. Schließe sie und versuche es noch einmal.')
      : t('Es wurde keine Kamera gefunden.'));
  }
}
const say = (text) => { message = text; render(); };

function search() {
  say(t('Board wird gesucht.'));
  // Erst den Hinweis zeichnen lassen, dann rechnen.
  requestAnimationFrame(() => setTimeout(() => {
    const img = frame(), found = findBoard(img);
    points = found?.points ?? ANCHORS.map(([x, y]) => [img.width / 2 + x / 170 * img.height * 0.35, img.height / 2 + y / 170 * img.height * 0.35]);
    step = 'adjust';
    say(found ? t('Liegt das Netz genau auf den Drähten? Sonst zieh die vier Punkte zurecht.') : t('Das Board wurde nicht erkannt. Zieh die vier Punkte auf die Außenkante des Doppelrings, jeweils auf den Draht zwischen den genannten Zahlen.'));
  }, 30));
}
function begin() {
  const H = homography(ANCHORS, points);
  if (!H) { say(t('Die vier Punkte ergeben kein Board. Sortiere sie neu.')); return; }
  tracker = new Tracker(H); lastDart = null; step = 'run';
  say(viewAngle(H, grab.width, grab.height) < 15 ? t('Die Kamera schaut sehr gerade aufs Board. Stell sie weiter seitlich oder tiefer, sonst verdeckt der Dart seine Spitze.') : t('Lass das Board kurz leer.'));
  loop();
}
function stop() { clearTimeout(timer); tracker = null; step = 'aim'; say(''); }

async function loop() {
  clearTimeout(timer);
  if (step !== 'run') return;
  const size = [grab.width, grab.height], img = frame();
  if (size[0] !== img.width || size[1] !== img.height) { stop(); say(t('Das Handy wurde gedreht. Suche das Board noch einmal.')); return; }
  for (const e of tracker.feed(img)) await handle(e);
  timer = setTimeout(loop, 120);
}
async function handle(e) {
  const m = current()?.match;
  if (e.type === 'ready') return say(t('Bereit. Wirf den ersten Dart.'));
  if (e.type === 'lost') { stop(); return say(t('Das Bild hat sich stark verändert. Zieh die Darts und suche das Board noch einmal.')); }
  if (!m || m.finished) { if (e.type === 'dart') say(m?.canGoOn ? t('Wähle zuerst, ob ihr weiterspielt.') : t('Starte zuerst ein Spiel.')); return; }
  if (e.type === 'dart') {
    lastDart = e.image;
    if (!await play('/dart', { n: e.n, m: e.m })) return;
    const now = current().match;
    if (!now || !now.visit.length) { tracker?.waitForEmpty(); say(t('Erkannt: {dart}. Aufnahme vorbei, zieh die Darts.', { dart: dartName(e) })); } else say(t('Erkannt: {dart}', { dart: dartName(e) }));
  } else if (e.type === 'empty') {
    lastDart = null;
    // Darts gezogen, bevor drei gezählt wurden: Der Rest ging daneben.
    if (e.darts && m.visit.length > 0) await play('/next');
    say(t('Board ist leer. Nächster Wurf.'));
  }
}

function paint() {
  const w = grab.width || video.videoWidth, h = grab.height || video.videoHeight;
  if (!w) return;
  overlay.width = w; overlay.height = h;
  const c = overlay.getContext('2d');
  if (!points || step === 'aim') return;
  const H = homography(ANCHORS, points), unit = w / overlay.clientWidth;
  if (!H) return;
  const line = (pts) => { c.beginPath(); pts.forEach((p, i) => { const [x, y] = project(H, p); i ? c.lineTo(x, y) : c.moveTo(x, y); }); };
  const at = (deg, r) => [Math.sin(deg * Math.PI / 180) * r, -Math.cos(deg * Math.PI / 180) * r];
  c.lineWidth = 1.5 * unit; c.strokeStyle = '#fff'; c.globalAlpha = step === 'run' ? 0.45 : 0.95;
  for (const r of [15.9, 99, 107, 162, 170]) { line(Array.from({ length: 73 }, (_, i) => at(i * 5, r))); c.stroke(); }
  for (let a = 9; a < 360; a += 18) { line([at(a, 15.9), at(a, 170)]); c.stroke(); }
  c.globalAlpha = 1;
  if (step === 'adjust') points.forEach(([x, y], i) => {
    c.beginPath(); c.arc(x, y, 16 * unit, 0, 7); c.lineWidth = 3 * unit; c.strokeStyle = '#000'; c.stroke(); c.lineWidth = 1.5 * unit; c.strokeStyle = '#fff'; c.stroke();
    c.font = `700 ${14 * unit}px "Sofia Sans"`; c.textAlign = 'center'; c.lineWidth = 4 * unit; c.strokeStyle = '#000'; c.strokeText(ANCHOR_NAMES[i], x, y - 22 * unit); c.fillStyle = '#fff'; c.fillText(ANCHOR_NAMES[i], x, y - 22 * unit);
  });
  if (lastDart) { c.beginPath(); c.arc(lastDart[0], lastDart[1], 9 * unit, 0, 7); c.lineWidth = 4 * unit; c.strokeStyle = '#ffe14d'; c.stroke(); }
}
const locate = (e) => { const b = overlay.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * overlay.width, (e.clientY - b.top) / b.height * overlay.height]; };
overlay.addEventListener('pointerdown', (e) => {
  if (step !== 'adjust') return;
  const [x, y] = locate(e), d = points.map((p) => Math.hypot(p[0] - x, p[1] - y));
  drag = d.indexOf(Math.min(...d)); overlay.setPointerCapture(e.pointerId);
  drag = Math.min(...d) < 60 * overlay.width / overlay.clientWidth ? drag : -1;
  if (drag >= 0) overlay.offset = [points[drag][0] - x, points[drag][1] - y];
});
overlay.addEventListener('pointermove', (e) => { if (drag < 0) return; const [x, y] = locate(e); points[drag] = [x + overlay.offset[0], y + overlay.offset[1]]; paint(); });
for (const name of ['pointerup', 'pointercancel']) overlay.addEventListener(name, () => { drag = -1; });

function render() {
  const main = (label, run) => el('button', { type: 'button', class: 'main', onclick: run }, label);
  const second = (label, run) => el('button', { type: 'button', class: 'second', onclick: run }, label);
  document.body.dataset.step = step;
  const parts = {
    start: () => [el('h1', {}, t('Kamera am Board')), el('ul', { class: 'tips' },
      el('li', {}, t('Stell das Handy fest auf ein Stativ, etwa einen Meter vor dem Board.')),
      el('li', {}, t('Schau schräg von der Seite oder von unten, nicht gerade von vorn.')),
      el('li', {}, t('Leuchte das Board hell und gleichmäßig aus.'))), message && el('p', { class: 'warn', role: 'alert' }, message), main(t('Kamera einschalten'), open)],
    aim: () => [el('p', { role: 'status' }, message || t('Zieh alle Darts und richte die Kamera so aus, dass das ganze Board zu sehen ist.')), main(t('Board suchen'), search)],
    adjust: () => [el('p', { role: 'status' }, message), main(t('Netz passt, Erkennung starten'), begin), second(t('Noch einmal suchen'), search)],
    run: () => [el('p', { role: 'status', class: 'seen' }, message), second(t('Neu einrichten'), stop)],
  }[step]();
  panel.replaceChildren(...parts.filter(Boolean));
  paint();
}
const drawPad = () => {
  const s = current();
  if (s && !s.board) { padBox.replaceChildren(el('h2', {}, t('Welches Board filmt die Kamera?')), boardList(s, chooseBoard)); return; }
  padBox.replaceChildren(s?.match ? pad(s, drawPad) : el('p', {}, t('Kein Spiel aktiv. '), el('a', { href: '/' }, t('Spiel starten'))));
};
// Wer von Hand "Weiter" oder "Zurück" tippt, soll keine alten Darts doppelt gezählt bekommen.
let seat = null;
live((s) => {
  const now = s.match && `${s.match.id}/${s.match.leg}/${s.match.current}`;
  if (seat && now !== seat && tracker?.darts) tracker.waitForEmpty();
  seat = now; follow(s.match); drawPad();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && step !== 'start' && video.paused) video.play().catch(() => toast('Tippe auf „Neu einrichten“, um die Kamera neu zu starten.')); });
addEventListener('resize', paint);
stayAwake();
render();
