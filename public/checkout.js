// Checkout: eine Kachel je Dart, direkt unter der Punktzahl und in einer Farbe, die sonst nirgends vorkommt.
import { t } from './i18n.js';
import { dartName, el } from './common.js';

// Grau heißt: Der Weg stimmt, aber gerade kann damit niemand ausmachen.
export const checkoutTiles = (way, dim = false) => el('div', { class: `checkout ${dim ? 'dim' : ''}` }, way && [
  el('p', {}, t('Checkout')),
  el('ol', {}, way.map((d) => el('li', {}, dartName(d))))]);
