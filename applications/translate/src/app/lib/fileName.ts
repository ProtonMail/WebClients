/**
 * A file name that is one name and nothing else, whoever wrote it (a Drive file can be shared by anyone): no folder
 * separators, so that an archive can't write it outside its folder, no control or direction characters, which can
 * disguise its extension, and not only dots, which a system reads as a folder.
 */
export const getSafeFileName = (name: string) => {
    const safe = name
        .replace(/[/\\]/g, '_')
        // Controls, and the direction marks, embeddings, overrides and isolates.
        .replace(/[\p{Cc}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu, '')
        .trim();
    if (/^\.*$/.test(safe)) {
        return safe ? '_' : 'file';
    }
    return safe;
};
