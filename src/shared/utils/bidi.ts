/**
 * A name set into a sentence, isolated (U+2068 FIRST STRONG ISOLATE ... U+2069 POP DIRECTIONAL
 * ISOLATE) so a right-to-left name does not reorder the words around it (Q-073; lb-bot's web UI
 * has the same helper). Empty for no name.
 */
export const iso = (name: null | string | undefined): string =>
    name === null || name === undefined || name === '' ? '' : `⁨${name}⁩`;
