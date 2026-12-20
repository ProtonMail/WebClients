/** Joining the chunks gives back the original text exactly. */
export const splitIntoChunks = (text: string, maxLength: number): string[] => {
    if (maxLength <= 0) {
        throw new Error('maxLength must be positive');
    }
    if (text.length <= maxLength) {
        return text ? [text] : [];
    }

    const chunks: string[] = [];
    let current = '';

    // Keep the separators so the document's layout survives the round trip.
    const pieces = text
        .split(/(\n{2,})/)
        .flatMap((block) => (block.length > maxLength ? block.split(/(\n)/) : [block]));

    for (const piece of pieces) {
        if (current.length + piece.length <= maxLength) {
            current += piece;
            continue;
        }
        if (current) {
            chunks.push(current);
            current = '';
        }
        if (piece.length <= maxLength) {
            current = piece;
            continue;
        }
        for (let index = 0; index < piece.length; index += maxLength) {
            chunks.push(piece.slice(index, index + maxLength));
        }
    }

    if (current) {
        chunks.push(current);
    }
    return chunks;
};
