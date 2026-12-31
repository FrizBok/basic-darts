// Drei Darstellungen für den Checkout, bewusst anders als alle Punktzahlen.
import { dartName, el, svg } from './common.js';
import { ORDER } from './vision.js';

export const dartWords = (d) => d.n === 25 ? (d.m === 2 ? 'Bull' : 'Single Bull') : d.m === 1 ? `Single ${d.n}` : `${d.m === 2 ? 'Double' : 'Triple'} ${d.n}`;
export const layout = () => document.documentElement.dataset.layout ?? 'board';

const pt = (deg, r) => `${(Math.sin(deg * Math.PI / 180) * r).toFixed(2)} ${(-Math.cos(deg * Math.PI / 180) * r).toFixed(2)}`;
const wedge = (deg, r0, r1) => `M${pt(deg - 9, r0)}A${r0} ${r0} 0 0 1 ${pt(deg + 9, r0)}L${pt(deg + 9, r1)}A${r1} ${r1} 0 0 0 ${pt(deg - 9, r1)}Z`;

/** Dartboard, auf dem nur die nötigen Felder leuchten. Das nächste Ziel ist voll, die späteren umrandet. */
export function targetBoard(way) {
  const root = svg('svg', { viewBox: '-196 -196 392 392', class: 'target-board', role: 'img', 'aria-label': `Checkout: ${way.map(dartWords).join(', ')}` });
  const lit = (n, m) => { const i = way.findIndex((d) => d.n === n && d.m === m); return i < 0 ? '' : i === 0 ? ' next' : ' later'; };
  const top = [];
  const add = (node, n, m) => { const c = lit(n, m); node.setAttribute('class', `seg${c}`); if (c) top.push(node); else root.append(node); };
  ORDER.forEach((n, i) => {
    const a = i * 18, tone = i % 2 ? 'b' : 'a';
    const part = (d, m) => { const s = svg('path', { d }); add(s, n, m); s.classList.add(tone, m > 1 ? 'ring' : 'plain-seg'); };
    part(`${wedge(a, 22, 88)}${wedge(a, 112, 148)}`, 1); part(wedge(a, 88, 112), 3); part(wedge(a, 148, 172), 2);
    if (way.some((d) => d.n === n)) { const [x, y] = pt(a, 185).split(' '); root.append(svg('text', { x, y, class: 'target-number' }, String(n))); }
  });
  add(svg('circle', { r: 22 }), 25, 1); add(svg('circle', { r: 11 }), 25, 2);
  root.append(...top);
  return root;
}
export const steps = (way) => el('ol', { class: 'steps' }, way.map((d, i) => el('li', { class: i ? '' : 'next' }, dartWords(d))));

/** Eigene Leiste, von der Punktzahl getrennt. */
export const checkoutBar = (way) => el('div', { class: `out-bar ${way ? 'has' : ''}` }, way && [el('span', {}, 'Checkout'), steps(way)]);

/** Drei Karten: geworfene Darts gefüllt, die noch nötigen als Ziel. */
export const dartCards = (visit, way) => el('ol', { class: 'cards' }, [0, 1, 2].map((i) => {
  const thrown = visit[i], aim = way?.[i - visit.length];
  if (thrown) return el('li', { class: 'thrown' }, el('strong', {}, dartName(thrown)));
  if (!aim) return el('li', {});
  const [word, value] = aim.n === 25 ? [aim.m === 2 ? 'Mitte' : 'Single', 'Bull'] : dartWords(aim).split(' ');
  return el('li', { class: `aim ${i === visit.length ? 'next' : ''}` }, el('small', {}, word), el('strong', {}, value));
}));
