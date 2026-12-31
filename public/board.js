// Dartboard als Trefferkarte: je dunkler ein Feld, desto öfter getroffen.
import { t } from './i18n.js';
import { el, svg } from './common.js';
import { ORDER } from './vision.js';

const pt = (deg, r) => `${(Math.sin(deg * Math.PI / 180) * r).toFixed(2)} ${(-Math.cos(deg * Math.PI / 180) * r).toFixed(2)}`;
const wedge = (deg, r0, r1) => `M${pt(deg - 9, r0)}A${r0} ${r0} 0 0 1 ${pt(deg + 9, r0)}L${pt(deg + 9, r1)}A${r1} ${r1} 0 0 0 ${pt(deg - 9, r1)}Z`;

export function hitMap(hits) {
  const max = Math.max(1, ...Object.values(hits).flatMap((h) => Object.values(h)));
  const note = el('p', { class: 'map-note', role: 'status' }, t('Tippe ein Feld an, um die Treffer zu sehen.'));
  const field = (shape, name, count) => {
    shape.style.setProperty('--heat', `${count ? 14 + 86 * Math.sqrt(count / max) : 0}%`);
    const show = () => { note.textContent = t('{name}: {n} Treffer', { name, n: count }); };
    shape.addEventListener('pointerenter', show); shape.addEventListener('click', show);
    shape.append(svg('title', {}, `${name}: ${count}`));
    return shape;
  };
  const root = svg('svg', { viewBox: '-205 -205 410 410', class: 'hit-map', role: 'img', 'aria-label': t('Trefferkarte des Dartboards') });
  ORDER.forEach((n, i) => {
    const a = i * 18, h = hits[n];
    // Ringe sind breiter als auf dem echten Board, damit man sie mit dem Finger trifft.
    root.append(
      field(svg('path', { d: `${wedge(a, 20, 92)}${wedge(a, 112, 152)}`, class: 'field' }), `Single ${n}`, h.s),
      field(svg('path', { d: wedge(a, 92, 112), class: 'field' }), `Triple ${n}`, h.t),
      field(svg('path', { d: wedge(a, 152, 172), class: 'field' }), `Double ${n}`, h.d));
    const [x, y] = pt(a, 189).split(' ');
    root.append(svg('text', { x, y, class: 'map-number' }, String(n)));
  });
  root.append(field(svg('circle', { r: 20, class: 'field' }), 'Single Bull', hits[25].s), field(svg('circle', { r: 9, class: 'field' }), 'Bull', hits[25].d));
  return el('figure', { class: 'map' }, root, note);
}
