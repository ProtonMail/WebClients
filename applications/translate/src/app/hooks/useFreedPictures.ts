import { useEffect, useRef } from 'react';

/**
 * Frees the memory of pictures as soon as they are no longer used, and of all of them at the end. Left to themselves,
 * browsers do it much later, and the pages of a long PDF add up.
 *
 * This runs after the components below have drawn: a canvas keeps what was drawn on it, so a picture can go then.
 */
export const useFreedPictures = (used: (ImageBitmap | undefined)[]) => {
    const lastRef = useRef(new Set<ImageBitmap>());

    useEffect(() => {
        const current = new Set(used.filter((picture) => picture !== undefined));
        lastRef.current.forEach((picture) => {
            if (!current.has(picture)) {
                picture.close();
            }
        });
        lastRef.current = current;
    });

    useEffect(
        () => () => {
            lastRef.current.forEach((picture) => picture.close());
            lastRef.current.clear();
        },
        []
    );
};
