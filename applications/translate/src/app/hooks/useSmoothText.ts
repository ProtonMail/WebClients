import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { SmoothTextState } from '../lib/smoothText';
import { advance, getCommonPrefixLength, getShownLength } from '../lib/smoothText';

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export const useSmoothText = (text: string, isStreaming: boolean) => {
    const [shown, setShown] = useState(text);
    const shownRef = useRef(text);
    const latestRef = useRef({ text, isStreaming });
    latestRef.current = { text, isStreaming };
    const paceRef = useRef<SmoothTextState>({ position: text.length, speed: 0 });
    const frameRef = useRef<number | undefined>(undefined);
    // The last chunk of a stream can come with its end: it is written like the others.
    const wasStreamingRef = useRef(isStreaming);

    const show = (next: string) => {
        shownRef.current = next;
        setShown(next);
    };

    useEffect(
        () => () => {
            if (frameRef.current !== undefined) {
                cancelAnimationFrame(frameRef.current);
            }
        },
        []
    );

    // Before the browser paints, so the whole of a new text never flashes before it is written.
    useLayoutEffect(() => {
        const wasStreaming = wasStreamingRef.current;
        wasStreamingRef.current = isStreaming;
        const isWriting = frameRef.current !== undefined;

        if ((!isStreaming && !wasStreaming && !isWriting) || prefersReducedMotion()) {
            if (frameRef.current !== undefined) {
                cancelAnimationFrame(frameRef.current);
                frameRef.current = undefined;
            }
            paceRef.current = { position: text.length, speed: 0 };
            show(text);
            return;
        }

        // What is shown and is still the same in the new text stays; the rest is written again.
        const kept = getCommonPrefixLength(shownRef.current, text);
        if (kept < paceRef.current.position) {
            paceRef.current = { ...paceRef.current, position: kept };
            show(text.slice(0, kept));
        }
        if (isWriting || kept >= text.length) {
            return;
        }

        let last = performance.now();
        const step = (now: number) => {
            // A frame late by more than a tenth of a second (a tab in the background) doesn't write more at once.
            const elapsed = Math.min(0.1, Math.max(0, (now - last) / 1000));
            last = now;
            const latest = latestRef.current;
            paceRef.current = advance(paceRef.current, latest.text.length, elapsed, latest.isStreaming);
            const next = latest.text.slice(0, getShownLength(latest.text, paceRef.current.position));
            if (next !== shownRef.current) {
                show(next);
            }
            frameRef.current = next.length < latest.text.length ? requestAnimationFrame(step) : undefined;
        };
        frameRef.current = requestAnimationFrame(step);
    }, [text, isStreaming]);

    return shown;
};
