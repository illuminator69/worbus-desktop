/**
 * Discovery stage 2 (Rulings 11 and 13): lb-bot's "Popular" mark joins a card's existing bottom
 * text line as plain text, so a late answer adds no line and nothing sits on the cover. Pure.
 */
export const popularLine = (content: null | number | string | undefined, word: string): string => {
    const text = content === null || content === undefined ? '' : String(content).trim();
    return text ? `${text} · ${word}` : word;
};
