/**
 * pptx-svg draws each slide as SVG in the app's own document without showing it: it writes the file's text and values
 * as escaped XML, and its pictures as data URLs. Only the frame, which can't reach the app or load anything, shows it.
 *
 * pptx-svg runs as WebAssembly with garbage collection (Chrome 119, Firefox 120, Safari 18.2): where it can't, drawing
 * fails and the text of the slides is shown instead. It is loaded with the first PowerPoint file.
 */
import type { PptxRenderer } from 'pptx-svg';

import { mendSlide, prepareSlides } from './drawing';

let renderer: Promise<PptxRenderer> | undefined;
const getRenderer = () => {
    renderer ??= import(/* webpackChunkName: "pptx-svg" */ 'pptx-svg').then(async ({ PptxRenderer: Renderer }) => {
        const created = new Renderer({ logLevel: 'silent', maxHistory: 0 });
        await created.init();
        return created;
    });
    // A browser that can't run it is asked again for the next file, in vain but harmlessly.
    renderer.catch(() => {
        renderer = undefined;
    });
    return renderer;
};

/** It holds one presentation at a time: the original and its translation are drawn one after the other. */
let queue: Promise<unknown> = Promise.resolve();

const escapeAttribute = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

export const renderSlidePages = (data: Uint8Array<ArrayBuffer>) => {
    const drawn = queue.then(async () => {
        const slides = await getRenderer();
        // A copy of its own, which it may keep, mended where it draws differently from PowerPoint
        const prepared = prepareSlides(data);
        await slides.loadPptx(prepared.data.slice().buffer);
        const pages: string[] = [];
        for (let index = 0; index < slides.getSlideCount(); index++) {
            const svg = slides.renderSlideSvg(index);
            if (svg.startsWith('ERROR')) {
                throw new Error(`Slide ${index + 1} can't be drawn`);
            }
            const width = /\bwidth="([\d.]+)"/.exec(svg)?.[1] ?? '960';
            const height = /\bheight="([\d.]+)"/.exec(svg)?.[1] ?? '540';
            const size = escapeAttribute(`width: ${Number(width)}px; min-height: ${Number(height)}px`);
            const mended = mendSlide(svg, prepared.hidden[index] ?? new Set());
            pages.push(`<section class="docx" style="${size}">${mended}</section>`);
        }
        return `<div class="docx-wrapper">${pages.join('')}</div>`;
    });
    queue = drawn.catch(() => undefined);
    return drawn;
};
