/**
 * The model sometimes writes a line break as the two characters `\n`. Where the source has no backslash of its own,
 * such as in code, they are a line break.
 */
export const restoreLineBreaks = (translation: string, source: string) =>
    source.includes('\\') ? translation : translation.replace(/ ?\\r?\\?n ?/g, '\n');
