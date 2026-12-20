import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { DEFAULT_STYLE } from '../lib/translationStyle';
import type { LayoutState } from './useLayoutTranslation';
import { useLayoutTranslation } from './useLayoutTranslation';

const work = vi.hoisted(() => ({
    signal: undefined as AbortSignal | undefined,
    send: undefined as ((event: unknown) => void) | undefined,
    fail: undefined as ((error: unknown) => void) | undefined,
    finish: undefined as ((result: unknown) => void) | undefined,
    close: vi.fn(),
}));

vi.mock('@proton/app-context/useApi', () => ({ useApi: () => work }));
vi.mock('../lib/layoutRequests', () => ({
    createLayoutRequests: vi.fn(),
    createAskLumo: (_: unknown, signal: AbortSignal) => {
        work.signal = signal;
    },
}));
vi.mock('../layout/LayoutClient', () => ({
    LayoutClient: class {
        close = work.close;

        constructor(_: unknown, onEvent: (event: unknown) => void) {
            work.send = onEvent;
        }

        translateImage() {
            return new Promise((resolve, reject) => {
                work.finish = resolve;
                work.fail = reject;
            });
        }

        translatePdf() {
            return this.translateImage();
        }
    },
}));

const image = new Blob([], { type: 'image/png' });
const pdf = new Blob([], { type: 'application/pdf' });
const style = DEFAULT_STYLE;

describe('useLayoutTranslation', () => {
    let state: LayoutState;
    let unmount: () => void;
    let render: (file: Blob) => void;

    const Test = ({ file }: { file: Blob }) => {
        state = useLayoutTranslation({ file, source: 'auto', target: 'fr', style, maxPdfPages: 0 });
        return null;
    };

    beforeEach(() => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        const root = createRoot(document.createElement('div'));
        render = (file) => act(() => root.render(<Test file={file} />));
        render(image);
        unmount = () => act(() => root.unmount());
    });
    afterEach(() => {
        unmount();
        vi.unstubAllGlobals();
    });

    it.each([
        [429, 'limit'],
        [422, 'error'],
    ])('stops all open requests when one fails with %i, and says so', async (status, expected) => {
        expect(state.status).toBe('translating');
        expect(work.signal?.aborted).toBe(false);
        await act(async () => work.fail?.(Object.assign(new Error(), { status })));
        expect(work.signal?.aborted).toBe(true);
        expect(work.close).toHaveBeenCalled();
        expect(state.status).toBe(expected);
    });

    it('frees a preview when the next one replaces it, and the last one at the end', () => {
        const [first, second] = [{ close: vi.fn() }, { close: vi.fn() }];
        act(() => work.send?.({ type: 'preview', picture: first, openLines: [] }));
        expect(first.close).not.toHaveBeenCalled();
        act(() => work.send?.({ type: 'preview', picture: second, openLines: [] }));
        expect(first.close).toHaveBeenCalledTimes(1);
        expect(second.close).not.toHaveBeenCalled();
        unmount();
        expect(second.close).toHaveBeenCalledTimes(1);
    });

    it('frees the preview of a page that is no longer shown', () => {
        const picture = { close: vi.fn() };
        act(() => work.send?.({ type: 'pages', pages: [[595, 842]] }));
        act(() => work.send?.({ type: 'page', page: 0, picture, isFinished: false }));
        expect(state.pages?.[0].picture).toBe(picture);
        act(() => work.send?.({ type: 'pages', pages: [[595, 842]] }));
        expect(picture.close).toHaveBeenCalledTimes(1);
    });

    it('leaves the pages of a finished PDF alone when a preview comes late', async () => {
        render(pdf);
        act(() => work.send?.({ type: 'pages', pages: [[595, 842]] }));
        await act(async () => work.finish?.({}));
        expect(state).toMatchObject({ status: 'done', pages: [{ isFinished: true }] });

        const picture = { close: vi.fn() };
        act(() => work.send?.({ type: 'paragraph', page: 0, place: { x0: 0, y0: 0, x1: 1, y1: 1 } }));
        act(() => work.send?.({ type: 'page', page: 0, picture, isFinished: false }));
        expect(state.pages).toEqual([{ size: [595, 842], isFinished: true }]);
        expect(picture.close).toHaveBeenCalledTimes(1);
    });
});
