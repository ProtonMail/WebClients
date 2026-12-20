import type { RefObject } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { LayoutClient } from '../layout/LayoutClient';
import type { PdfVersion } from '../layout/messages';
import { useFreedPictures } from './useFreedPictures';
import type { LayoutState } from './useLayoutTranslation';

interface Options {
    state: LayoutState;
    clientRef: RefObject<LayoutClient | undefined>;
    version: PdfVersion;
    /** The pages to draw. Others are forgotten: a long PDF would take too much memory. */
    wanted: number[];
    /** In CSS pixels. Nothing is drawn before it is known. */
    width: number;
}

export const usePagePictures = ({ state, clientRef, version, wanted, width }: Options) => {
    // Each picture with the revision of the PDF it was drawn from: a page of a PDF made again with the reader's changes
    // keeps the picture it had until the new one is there, instead of going blank.
    const [drawn, setDrawn] = useState<Record<string, { picture: ImageBitmap; revision: number }>>({});
    const drawnRef = useRef(drawn);
    drawnRef.current = drawn;
    useFreedPictures(Object.values(drawn).map(({ picture }) => picture));
    const { pages, status, revision = 0 } = state;
    const isDone = status === 'done';
    const source: PdfVersion = version === 'translated' && isDone ? 'translated' : 'original';
    const numbers = [...new Set(wanted)].join();
    const getKey = (number: number) => `${source}:${number}:${width}`;

    useEffect(() => {
        const needed = numbers ? numbers.split(',').map(Number) : [];
        // Also those that were drawn in another size, or before the PDF was finished
        const keys = needed.map(getKey);
        setDrawn((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => keys.includes(key))));
        if (!width) {
            return;
        }
        let isCurrent = true;
        const draw = async (number: number) => {
            const key = getKey(number);
            const pixels = Math.round(width * Math.min(window.devicePixelRatio, 2));
            const picture = await clientRef.current?.renderPage(number, source, pixels);
            if (isCurrent && picture) {
                setDrawn((previous) => ({ ...previous, [key]: { picture, revision } }));
            } else {
                picture?.close();
            }
        };
        needed
            .filter((number) => drawnRef.current[getKey(number)]?.revision !== revision)
            .forEach((number) => {
                void draw(number);
            });
        return () => {
            isCurrent = false;
        };
    }, [numbers, source, width, revision]);

    return (number: number) => {
        const translated = version === 'translated' && !isDone ? pages?.[number]?.picture : undefined;
        return translated ?? drawn[getKey(number)]?.picture;
    };
};
