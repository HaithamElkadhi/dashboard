// JEEXPERT Orientation Italy: recommends Italian degrees from the student file, with fixed rules.
// Same answers, same result. The table of degrees is fieldRules.js.
import { DOMAINS, DOMAIN_EN, SYNONYMS } from './fieldRules.js';

/** Lowercase words only: no accents, no punctuation, one space between words. */
export const plain = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();

// Longest first, so that "génie informatique" is not also read as "informatique".
const PHRASES = DOMAINS.flatMap((domain) => [domain, DOMAIN_EN[domain], ...SYNONYMS[domain]].map((x) => ({ domain, phrase: ` ${plain(x)} ` })))
  .sort((a, b) => b.phrase.length - a.phrase.length);

/** The domains named in a text, in its order, two at most. Empty when nothing is recognised. */
export function recognizeDomains(text) {
  let rest = ` ${plain(text)} `;
  const found = [];
  for (const { domain, phrase } of PHRASES) {
    const at = rest.indexOf(phrase);
    if (at < 0) continue;
    if (!found.some((x) => x.domain === domain)) found.push({ domain, at });
    // Blanked, not removed: positions stay right and the words around keep their spaces.
    rest = `${rest.slice(0, at)} ${'#'.repeat(phrase.length - 2)} ${rest.slice(at + phrase.length)}`;
  }
  return found.sort((a, b) => a.at - b.at).slice(0, 2).map((x) => x.domain);
}
