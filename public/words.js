// Zahlen als Wörter: Die Stimme spricht ausgeschriebene Zahlen deutlich, Ziffern dagegen nicht.
// Auch die Lücke nach "hundert" ist Absicht, zusammengeschrieben wird aus 121 manchmal 120.
// "fümfzig" steht mit m, weil "fünfzig" in Zahlen wie 53 oft wie "vierzig" klingt.
const DE = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
const DE_TENS = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fümfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
const EN = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** Ganze Zahl von 0 bis 999 als Wort */
export function words(n, lang) {
  if (lang === 'en') {
    if (n >= 100) return `${EN[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${words(n % 100, lang)}` : ''}`;
    return n < 20 ? EN[n] : `${EN_TENS[Math.floor(n / 10)]}${n % 10 ? `-${EN[n % 10]}` : ''}`;
  }
  if (n >= 100) return `${n < 200 ? '' : DE[Math.floor(n / 100)]}hundert${n % 100 ? ` ${words(n % 100, lang)}` : ''}`;
  if (n < 20) return DE[n];
  return `${n % 10 ? `${n % 10 === 1 ? 'ein' : DE[n % 10]}und` : ''}${DE_TENS[Math.floor(n / 10)]}`;
}
