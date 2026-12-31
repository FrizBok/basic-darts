// Checkout: eine Kachel je Dart, direkt unter der Punktzahl und in einer Farbe, die sonst nirgends vorkommt.
import { dartName, el } from './common.js';

export const checkoutTiles = (way) => el('div', { class: 'checkout' }, way && [
  el('p', {}, 'Checkout'),
  el('ol', {}, way.map((d) => el('li', {}, dartName(d))))]);
