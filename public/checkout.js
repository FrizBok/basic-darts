// Checkout: eine Kachel je Dart, direkt unter der Punktzahl und in einer Farbe, die sonst nirgends vorkommt.
import { t } from './i18n.js';
import { dartName, el } from './common.js';

export const checkoutTiles = (way) => el('div', { class: 'checkout' }, way && [
  el('p', {}, t('Checkout')),
  el('ol', {}, way.map((d) => el('li', {}, dartName(d))))]);
