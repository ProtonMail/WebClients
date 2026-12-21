import { useEffect, useRef, useState } from 'react';

import { useApi } from '@proton/app-context/useApi';

import type { FoundLines, LayoutProgress, ImageResult, PdfResult } from '../layout/LayoutClient';
import { LayoutClient } from '../layout/LayoutClient';
import type { LayoutErrorReason } from '../layout/errors';
import { LayoutError } from '../layout/errors';
import type { Rect } from '../layout/pdf/geometry';
import { isConnectionError, isUsageLimitError } from '../lib/errors';
import type { Language, SourceLanguage } from '../lib/languages';
import { createAskLumo, createLayoutRequests } from '../lib/layoutRequests';
import type { TranslationStyle } from '../lib/translationStyle';
import type { Usage } from '../lib/usage';
import { createUsage } from '../lib/usage';
import { useFreedPictures } from './useFreedPictures';

export interface PageState {
    size: [number, number];
    picture?: ImageBitmap;
    /** The paragraph that is being translated. */
    place?: Rect;
    /** How much of its translation is written, from 0 to 1 */
    share?: number;
    /** All of its text is there. It may still have to be drawn. */
    isTranslated?: boolean;
    isFinished: boolean;
}

export interface LayoutState {
    /** `limit`: the API refused a request because the plan's usage limit is reached. */
    status: 'idle' | 'translating' | 'done' | 'error' | 'limit';
    reason?: LayoutErrorReason;
    isOffline?: boolean;
    progress?: LayoutProgress;
    lines?: FoundLines;
    preview?: ImageBitmap;
    openLines?: FoundLines['quads'];
    image?: ImageResult;
    pages?: PageState[];
    pdf?: PdfResult;
    /** How many times the finished PDF was made again with the reader's changes: its pages are drawn again. */
    revision?: number;
}

interface Options {
    file?: Blob;
    source: SourceLanguage;
    target: Language;
    style: TranslationStyle;
    /** The model reasons first, for a PDF whose careful translation is asked for */
    isCareful?: boolean;
    maxPdfPages: number;
}

const changePage = (state: LayoutState, number: number, change: Partial<PageState>): LayoutState => ({
    ...state,
    pages: state.pages?.map((page, index) => (index === number ? { ...page, ...change } : page)),
});

export const useLayoutTranslation = ({ file, source, target, style, isCareful = false, maxPdfPages }: Options) => {
    const api = useApi();
    const [state, setState] = useState<LayoutState>({ status: 'idle' });
    const clientRef = useRef<LayoutClient | undefined>(undefined);
    const usageRef = useRef<Usage>(undefined);
    useFreedPictures([state.preview, ...(state.pages ?? []).map(({ picture }) => picture)]);

    useEffect(() => {
        if (!file) {
            setState({ status: 'idle' });
            return;
        }

        const controller = new AbortController();
        const update = (change: (state: LayoutState) => LayoutState) => {
            if (!controller.signal.aborted) {
                setState(change);
            }
        };

        const usage = createUsage(file.type === 'application/pdf' ? 'document' : 'image');
        usageRef.current = usage;

        const requests = createLayoutRequests(createAskLumo(api, controller.signal, usage), {
            source,
            target,
            style,
            isCareful,
        });
        let isDone = false;
        const client = new LayoutClient(requests, (event) => {
            if (isDone) {
                // A preview that was still being drawn. The finished document has better pages.
                if ('picture' in event) {
                    event.picture.close();
                }
                return;
            }
            update((previous) => {
                switch (event.type) {
                    case 'lines':
                        return { ...previous, lines: event };
                    case 'progress':
                        return { ...previous, progress: event };
                    case 'preview':
                        return { ...previous, preview: event.picture, openLines: event.openLines };
                    case 'pages':
                        return { ...previous, pages: event.pages.map((size) => ({ size, isFinished: false })) };
                    case 'page':
                        return changePage(previous, event.page, {
                            picture: event.picture,
                            isFinished: event.isFinished,
                        });
                    case 'paragraph':
                        return changePage(previous, event.page, {
                            place: event.place,
                            share: event.share,
                            isTranslated: !event.place,
                        });
                }
            });
        });
        clientRef.current = client;
        setState({ status: 'translating' });

        const translate = async () => {
            try {
                if (file.type === 'application/pdf') {
                    const pdf = await client.translatePdf(file, target, maxPdfPages);
                    isDone = true;
                    update((previous) => ({
                        ...previous,
                        status: 'done',
                        pdf,
                        // From here on, pages are drawn from the finished PDF.
                        pages: previous.pages?.map(({ size }) => ({ size, isFinished: true })),
                    }));
                } else {
                    const image = await client.translateImage(file, target);
                    isDone = true;
                    update((previous) => ({ ...previous, status: 'done', image }));
                }
            } catch (error) {
                if (controller.signal.aborted) {
                    return;
                }
                // The other requests have to stop too: they would go on, and count towards the user's limit.
                controller.abort();
                client.close();
                const reason = error instanceof LayoutError ? error.reason : undefined;
                setState({
                    status: isUsageLimitError(error) ? 'limit' : 'error',
                    reason,
                    isOffline: reason === undefined && isConnectionError(error),
                });
            }
        };
        void translate();

        return () => {
            controller.abort();
            client.close();
        };
        // `style` is compared by value so a new object with the same options doesn't translate again.
    }, [api, file, source, target, JSON.stringify(style), isCareful, maxPdfPages]);

    const edit = async (changes: Record<string, string>) => {
        const client = clientRef.current;
        if (!client) {
            throw new Error('The file is no longer open');
        }
        if (file?.type === 'application/pdf') {
            const pdf = await client.editPdf(changes);
            setState((previous) => ({ ...previous, pdf, revision: (previous.revision ?? 0) + 1 }));
        } else {
            const image = await client.editImage(changes);
            setState((previous) => ({ ...previous, image }));
        }
    };

    const getUsage = () => {
        usageRef.current ??= createUsage(file?.type === 'application/pdf' ? 'document' : 'image');

        return usageRef.current;
    };

    return { ...state, clientRef, edit, getUsage };
};
