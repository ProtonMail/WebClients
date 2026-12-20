import { useEffect, useRef, useState } from 'react';

import useModalState from '@proton/components/components/modalTwo/useModalState';
import LinkConfirmationModal from '@proton/components/components/notifications/LinkConfirmationModal/LinkConfirmationModal';
import { punycodeUrl } from '@proton/components/helpers/url';

import { reportFrameDrag, reportFrameDrop } from './FileDrop';

const FRAME_SCRIPT = new URL('../layout/word/frame.js', import.meta.url).href;

let frameCode: Promise<string | undefined> | undefined;
const loadFrameCode = () => {
    frameCode ??= fetch(FRAME_SCRIPT)
        .then((response) => (response.ok ? response.text() : undefined))
        .catch(() => undefined);
    return frameCode;
};

/**
 * The pages as a list or a book. The book is the PDF book's (`PdfBook.scss`), and the marks on the paragraphs being
 * translated are those of PDF pages (`LayoutPreview.scss`).
 */
const FRAME_STYLE = `
html, body { margin: 0; overflow: hidden; }
html.is-book, html.is-book body { height: 100%; }
.docx-wrapper { background: transparent !important; padding: 0 !important; transform-origin: 0 0; }
.docx-wrapper > section.docx { box-shadow: none !important; }
body > .docx-wrapper > section.docx { margin: 0 0 var(--gap, 8px) !important; }
body > .docx-wrapper > section.docx:last-child { margin-block-end: 0 !important; }
.is-book body > .docx-wrapper { display: block !important; }
.is-book body > .docx-wrapper > section.docx { margin: 0 !important; box-shadow: 0 1px 2px rgb(0 0 0 / 0.08) !important; }
.book { position: fixed; perspective: 140rem; perspective-origin: 50% 40%; pointer-events: none; }
.book__shade, .book__sheet { position: absolute; inset: 0; }
.book__shade {
    background: linear-gradient(90deg, rgb(0 0 0 / 0.2), rgb(0 0 0 / 0.04) 35%, transparent 60%);
    animation: book-shade var(--book-turn) ease-in-out both;
}
.book__sheet {
    transform-style: preserve-3d;
    transform-origin: 0 50%;
    animation: book-turn var(--book-turn) var(--book-delay) cubic-bezier(0.45, 0.05, 0.35, 1) both;
}
.book__strip {
    position: absolute;
    inset-block: 0;
    inset-inline-start: 0;
    inline-size: 12.5%;
    transform-style: preserve-3d;
    transform-origin: 0 50%;
    animation: book-bend var(--book-turn) var(--book-delay) linear both;
}
.book__strip .book__strip { inset-inline-start: 100%; inline-size: 100%; }
.book__face {
    position: absolute;
    inset: 0;
    inline-size: calc(100% + 0.75px);
    block-size: 100%;
    overflow: hidden;
    background: white;
    backface-visibility: hidden;
    animation: book-fade var(--book-turn) var(--book-delay) linear both;
}
.book__face > .docx-wrapper { position: absolute; inset-block-start: 0; inset-inline-start: 0; }
.book__face--back {
    background: linear-gradient(270deg, rgb(226 226 233), rgb(250 250 252) 45%, rgb(240 240 245)) no-repeat;
    background-size: 800% 100%;
    background-position: calc((7 - var(--strip)) * 100% / 7) 0;
    transform: rotateY(180deg);
}
.book__sheet--back, .book__sheet--back .book__strip, .book__sheet--back .book__face { animation-direction: reverse; }
@keyframes book-turn { from { transform: rotateY(0deg); } to { transform: rotateY(-178deg); } }
@keyframes book-bend { 0%, 100% { transform: rotateY(0deg); } 28% { transform: rotateY(-7deg); } 72% { transform: rotateY(5deg); } }
@keyframes book-fade { 0%, 62% { opacity: 1; } 92%, 100% { opacity: 0; } }
@keyframes book-shade { 0%, 100% { opacity: 0; } 35% { opacity: 1; } }
.marks { position: fixed; inset: 0; pointer-events: none; }
.marks__mark {
    position: absolute;
    overflow: hidden;
    border-radius: 0.2rem;
    background: color-mix(in srgb, var(--accent, #6d4aff) 16%, transparent);
    box-shadow: 0 0 0 0.25rem color-mix(in srgb, var(--accent, #6d4aff) 16%, transparent);
    mix-blend-mode: multiply;
}
.marks__mark::before {
    content: '';
    position: absolute;
    inset-block: 0;
    left: 0;
    inline-size: 60%;
    background: linear-gradient(100deg, transparent 35%, rgb(255 255 255 / 0.45) 50%, transparent 65%);
    transform: translateX(100%);
}
.marks__mark::after {
    content: '';
    position: absolute;
    inset-inline: 0;
    inset-block-start: 0;
    block-size: calc(var(--share, 0) * 100%);
    background: color-mix(in srgb, var(--accent, #6d4aff) 18%, transparent);
}
@media (prefers-reduced-motion: no-preference) {
    .marks__mark { animation: mark-in 0.3s ease-out both; }
    .marks__mark::before { animation: mark-shine 1.6s linear var(--delay, 0s) infinite backwards; }
    .marks__mark::after { transition: block-size 0.4s ease-out; }
}
@keyframes mark-shine { from { transform: translateX(-100%); } to { transform: translateX(166.67%); } }
@keyframes mark-in { from { opacity: 0; } }
[data-part] { cursor: pointer; }
.picks { position: fixed; inset: 0; pointer-events: none; }
.picks__part { position: absolute; border-radius: 0.2rem; mix-blend-mode: multiply; }
.picks__part.is-hovered {
    background: color-mix(in srgb, var(--accent, #6d4aff) 10%, transparent);
    box-shadow: 0 0 0 0.25rem color-mix(in srgb, var(--accent, #6d4aff) 10%, transparent);
}
.picks__part.is-active {
    background: color-mix(in srgb, var(--accent, #6d4aff) 18%, transparent);
    box-shadow: 0 0 0 0.25rem color-mix(in srgb, var(--accent, #6d4aff) 18%, transparent);
}
.picks__part.is-edited::before {
    content: '';
    position: absolute;
    inset-block: 0;
    inset-inline-start: -0.5rem;
    inline-size: 2px;
    border-radius: 1px;
    background: var(--accent, #6d4aff);
}
.picks__part.is-commented::after {
    content: '';
    position: absolute;
    inset-block-start: -0.375rem;
    inset-inline-end: -0.375rem;
    inline-size: 0.5rem;
    block-size: 0.5rem;
    border-radius: 50%;
    background: var(--accent, #6d4aff);
}
`;

/**
 * The frame's page. It runs its script and loads nothing, wherever the styles of a file point: the app gives it the
 * pictures and fonts as data URLs. Its script is inline, which works even where a frame can't load anything (as on
 * localhost), and also comes from the app's assets, where a policy of the app keeps inline scripts out.
 */
const getFramePage = (code: string | undefined) => {
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, '0')
    ).join('');
    const policy = [
        "default-src 'none'",
        `script-src 'nonce-${nonce}' ${FRAME_SCRIPT}`,
        "style-src 'unsafe-inline'",
        'img-src data:',
        'font-src data:',
        "base-uri 'none'",
        "form-action 'none'",
    ].join('; ');
    // A script can't end before its end, whatever its text says.
    const inline = code ? `<script nonce="${nonce}">${code.replace(/<\/(script)/gi, '<\\/$1')}</script>` : '';
    return `<!doctype html>
<html>
    <head>
        <meta http-equiv="Content-Security-Policy" content="${policy}">
        <style>${FRAME_STYLE}</style>
    </head>
    <body>
        ${inline}
        <script src="${FRAME_SCRIPT}"></script>
    </body>
</html>`;
};

/**
 * A link of the file as it would open, or nothing for one that may not: web pages and mail only. Plain `http:` is
 * allowed, because documents link to such pages, but only after the reader confirms it, with its address in full. Web
 * addresses are shown in punycode, so that letters of another script that look the same can't pass for the real ones.
 */
const getOpenableLink = (href: string) => {
    try {
        const url = new URL(href);
        if (url.protocol === 'mailto:') {
            return url.href;
        }
        if (url.protocol === 'https:' || url.protocol === 'http:') {
            return punycodeUrl(url.href);
        }
    } catch {
        // Not an address
    }
    return undefined;
};
const START_TIMEOUT = 5000;

const getBackground = (element: Element | null) => {
    for (let current = element; current; current = current.parentElement) {
        const color = getComputedStyle(current).backgroundColor;
        if (color && color !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(color)) {
            return color;
        }
    }
    return '';
};

interface WordView {
    mode: 'book' | 'list';
    /** The page the book is open at, from 0 */
    page: number;
    /** The beginning of the first paragraph that isn't translated yet, whose page the frame looks for */
    pending?: string;
    /** The beginnings of the paragraphs being translated, which the frame marks, and how much of each is written */
    working?: { text: string; share: number }[];
    /** The height of the tallest page on either side, at its own size, which the pages of the book share */
    paper?: number;
}

export interface WordLayout {
    count: number;
    isBook: boolean;
    /** The page with the paragraph that isn't translated yet, or -1 */
    pending: number;
    /** The height of its tallest page, at its own size */
    tallest: number;
}

interface Props {
    data: Uint8Array<ArrayBuffer> | undefined;
    /** Draws the file as pages of markup, in sections of a `.docx-wrapper` */
    render: (data: Uint8Array<ArrayBuffer>) => Promise<string>;
    title: string;
    view: WordView;
    onError: () => void;
    onLayout?: (layout: WordLayout) => void;
    onTurn?: (step: 1 | -1) => void;
    onOpen?: (page: number) => void;
    /** The beginnings of paragraphs whose pages the frame tells with `onPlaces`, -1 for those it doesn't find */
    clues?: string[];
    onPlaces?: (pages: number[]) => void;
    editable?: { parts: EditablePart[]; active?: number };
    /** A part was picked, with what lies over it in the app; nothing when the reader clicked elsewhere on the pages */
    onPick?: (index: number | undefined, anchor: HTMLElement) => void;
}

interface EditablePart {
    index: number;
    text: string;
    isEdited: boolean;
    hasComment: boolean;
}

/**
 * A Word file as its pages, as wide as the side they are on, in a frame that can't reach the app (as Drive shows Word
 * files). The frame is as high as the pages, so it scrolls with the side it is on.
 */
export const WordPages = ({
    data,
    render,
    title,
    view,
    clues,
    onError,
    onLayout,
    onTurn,
    onOpen,
    onPlaces,
    editable,
    onPick,
}: Props) => {
    const renderRef = useRef(render);
    renderRef.current = render;
    const frameRef = useRef<HTMLIFrameElement>(null);
    const [isReady, setReady] = useState(false);
    const [height, setHeight] = useState(0);
    const [url, setUrl] = useState<string>();
    useEffect(() => {
        let created: string | undefined;
        let isCurrent = true;
        void loadFrameCode().then((code) => {
            if (isCurrent) {
                created = URL.createObjectURL(new Blob([getFramePage(code)], { type: 'text/html' }));
                setUrl(created);
            }
        });
        return () => {
            isCurrent = false;
            if (created) {
                URL.revokeObjectURL(created);
            }
        };
    }, []);

    // The latest file waits while another is being drawn, and replaces any that waited before it.
    const waitingRef = useRef<Uint8Array<ArrayBuffer> | undefined>(undefined);
    const isDrawingRef = useRef(false);
    const onErrorRef = useRef(onError);
    onErrorRef.current = onError;
    const handlersRef = useRef({ onLayout, onTurn, onOpen, onPlaces, onPick });
    handlersRef.current = { onLayout, onTurn, onOpen, onPlaces, onPick };
    const anchorRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef(view);
    viewRef.current = view;
    const portRef = useRef<MessagePort | undefined>(undefined);
    const post = (message: unknown) => portRef.current?.postMessage(message);
    const [link, setLink] = useState('');
    const [linkModalProps, setLinkModalOpen, renderLinkModal] = useModalState();
    const isLinkModalOpenRef = useRef(false);
    isLinkModalOpenRef.current = linkModalProps.open;

    useEffect(() => {
        const handleMessage = (message: MessageEvent['data']) => {
            const frame = frameRef.current;
            if (!frame) {
                return;
            }
            if (message?.type === 'height' && Number.isFinite(message.height)) {
                setHeight(Math.max(0, message.height));
            } else if (message?.type === 'link' && typeof message.href === 'string') {
                // Link text and address can differ, and the file may be anyone's: the reader sees where it leads first.
                const openable = getOpenableLink(message.href);
                if (openable && !isLinkModalOpenRef.current) {
                    setLink(openable);
                    setLinkModalOpen(true);
                }
            } else if (
                message?.type === 'layout' &&
                Number.isInteger(message.count) &&
                Number.isInteger(message.pending) &&
                typeof message.isBook === 'boolean' &&
                Number.isFinite(message.tallest)
            ) {
                handlersRef.current.onLayout?.({
                    count: message.count,
                    isBook: message.isBook,
                    pending: message.pending,
                    tallest: Math.max(0, message.tallest),
                });
            } else if (
                message?.type === 'places' &&
                Array.isArray(message.pages) &&
                message.pages.every((number: unknown) => Number.isInteger(number))
            ) {
                handlersRef.current.onPlaces?.(message.pages);
            } else if (message?.type === 'turn' && (message.step === 1 || message.step === -1)) {
                handlersRef.current.onTurn?.(message.step);
            } else if (message?.type === 'open' && Number.isInteger(message.page) && message.page >= 0) {
                handlersRef.current.onOpen?.(message.page);
            } else if (message?.type === 'pick' && Number.isInteger(message.index)) {
                const anchor = anchorRef.current;
                const { left, top, width, height } = message.rect ?? {};
                if (!anchor) {
                    return;
                }
                if (message.index < 0 || ![left, top, width, height].every(Number.isFinite)) {
                    handlersRef.current.onPick?.(undefined, anchor);
                    return;
                }
                const place = frame.getBoundingClientRect();
                Object.assign(anchor.style, {
                    left: `${place.left + left}px`,
                    top: `${place.top + top}px`,
                    width: `${width}px`,
                    height: `${height}px`,
                });
                handlersRef.current.onPick?.(message.index, anchor);
            } else if (message?.type === 'file-drag') {
                reportFrameDrag();
            } else if (message?.type === 'file-drop') {
                reportFrameDrop(message.files);
            } else if (message?.type === 'jump' && Number.isFinite(message.top)) {
                frame.parentElement?.closest('.overflow-auto')?.scrollBy({
                    top: frame.getBoundingClientRect().top + message.top - 16,
                    behavior: 'smooth',
                });
            }
        };
        // The frame says it is ready, once, and gets the port of a channel of its own, which carries every message
        // after that: no other window can read what the app sends, or send what the frame would.
        const handleReady = (event: MessageEvent) => {
            const frame = frameRef.current;
            if (
                !frame?.contentWindow ||
                portRef.current ||
                event.source !== frame.contentWindow ||
                event.origin !== 'null' ||
                event.data?.type !== 'ready'
            ) {
                return;
            }
            const channel = new MessageChannel();
            channel.port1.onmessage = (portEvent) => handleMessage(portEvent.data);
            portRef.current = channel.port1;
            // A sandboxed frame has no origin to name.
            frame.contentWindow.postMessage({ type: 'port' }, '*', [channel.port2]);
            window.removeEventListener('message', handleReady);
            setReady(true);
        };
        window.addEventListener('message', handleReady);
        return () => {
            window.removeEventListener('message', handleReady);
            portRef.current?.close();
            portRef.current = undefined;
        };
    }, []);

    // A frame that doesn't start, because a policy of the page or the browser keeps its script out, shows nothing.
    useEffect(() => {
        if (isReady || !url) {
            return;
        }
        const timer = setTimeout(() => onErrorRef.current(), START_TIMEOUT);
        return () => clearTimeout(timer);
    }, [isReady, url]);

    useEffect(() => {
        if (!isReady || !data) {
            return;
        }
        waitingRef.current = data;
        if (isDrawingRef.current) {
            return;
        }
        isDrawingRef.current = true;
        const draw = async () => {
            while (waitingRef.current) {
                const next = waitingRef.current;
                waitingRef.current = undefined;
                const html = await renderRef.current(next);
                const frame = frameRef.current;
                post({
                    type: 'pages',
                    html,
                    background: getBackground(frame?.parentElement ?? null),
                    accent: getComputedStyle(document.documentElement).getPropertyValue('--primary').trim(),
                    view: viewRef.current,
                });
            }
        };
        draw()
            .catch(() => onErrorRef.current())
            .finally(() => {
                isDrawingRef.current = false;
            });
    }, [isReady, data]);

    const editableKey = editable ? JSON.stringify(editable) : '';
    useEffect(() => {
        if (isReady) {
            post({ type: 'editable', parts: editable?.parts ?? [], active: editable?.active });
        }
    }, [isReady, editableKey]);

    useEffect(() => {
        if (isReady && clues?.length) {
            post({ type: 'clues', clues });
        }
    }, [isReady, clues]);

    const { mode, page, pending, paper } = view;
    const working = view.working?.map(({ text, share }) => `${share.toFixed(2)} ${text}`).join('\n') ?? '';
    useEffect(() => {
        if (isReady) {
            post({ type: 'view', view: viewRef.current });
        }
    }, [isReady, mode, page, pending, working, paper]);

    return (
        <>
            <iframe
                ref={frameRef}
                title={title}
                src={url}
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                className="block w-full border-0"
                // A book is as high as its side. A list is as high as its pages, and scrolls with the side.
                style={{ height: mode === 'book' ? 'var(--book-room, 100%)' : height || '100%' }}
            />
            <div ref={anchorRef} className="fixed pointer-events-none" aria-hidden="true" />
            {/* As Mail asks before a link in a message opens. Never "don't ask again", which is a Mail setting. */}
            {renderLinkModal && <LinkConfirmationModal {...linkModalProps} link={link} isOutside />}
        </>
    );
};
