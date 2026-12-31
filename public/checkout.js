// Checkout: eine Kachel je Dart, direkt unter der Punktzahl und in einer Farbe, die sonst nirgends vorkommt.
import { el } from './common.js';

const words = (d) => d.n === 25 ? ['', d.m === 2 ? 'Bull' : '25'] : [['Single', 'Double', 'Triple'][d.m - 1], String(d.n)];

export const checkoutTiles = (way) => el('div', { class: 'checkout' }, way && [
  el('p', {}, 'Checkout'),
  el('ol', {}, way.map((d) => { const [ring, value] = words(d); return el('li', {}, ring && el('small', {}, ring), el('strong', {}, value)); }))]);
