import type { ReactNode } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { usePopper } from '@proton/atoms/Popper/usePopper';

import type { Language } from '../lib/languages';
import { isRewriteCandidate } from '../lib/rewrite';
import type { Usage } from '../lib/usage';
import { isLookupCandidate } from '../lib/wordInsight';
import { RewriteCard } from './RewriteCard';
import { WordInsightCard } from './WordInsightCard';
import { IconPenSparkle, IconSearch, IconX } from './icons';

import './SelectionActions.scss';

interface Props {
    /** The whole text shown in `children`. */
    text: string;
    language?: Language;
    explainIn: Language;
    translateInto: Language;
    rewrite?: { sourceText: string; source?: Language; target: Language; onDone: (translation: string) => void };
    getUsage: () => Usage;
    onLimit: () => void;
    className?: string;
    children: ReactNode;
}

/** What the menu and the card are placed next to. Read again whenever the page moves, so they follow it. */
interface Anchor {
    getBoundingClientRect: () => DOMRect;
    contextElement: Element;
}

interface Selection {
    text: string;
    start: number;
    end: number;
    anchor: Anchor;
    /** The selected words in the page, to keep them marked. Not available in a text field. */
    range?: Range;
}

type Mode = 'menu' | 'lookup' | 'rewrite';

const HIGHLIGHT_NAME = 'translate-selection';
const WORD_SELECTOR = '.translate-word';
const MARGIN = 8;

const getLineRects = (range: Range) =>
    Array.from(range.getClientRects()).filter((rect) => rect.width > 0 && rect.height > 0);

/**
 * Anchors to one line of a selection: the one the pointer let go on, or the last one. A long selection can cover
 * most of the screen, which leaves no room around it as a whole.
 */
const getRangeAnchor = (range: Range, container: Element, point?: { x: number; y: number }): Anchor => {
    const lines = getLineRects(range);
    const distance = (rect: DOMRect) => (point ? Math.max(0, rect.top - point.y, point.y - rect.bottom) : 0);
    const line = lines.reduce(
        (nearest, rect, index) => (distance(rect) <= distance(lines[nearest]) ? index : nearest),
        0
    );
    return {
        getBoundingClientRect: () => {
            const current = getLineRects(range);
            // Text that reflowed can have fewer lines.
            return current[Math.min(line, current.length - 1)] ?? range.getBoundingClientRect();
        },
        contextElement: container,
    };
};

/** A text field gives no position for its selection: the pointer is where it ended, kept relative to the field. */
const getFieldAnchor = (field: HTMLTextAreaElement, point?: { x: number; y: number }): Anchor => {
    const rect = field.getBoundingClientRect();
    const x = (point?.x ?? rect.left + 24) - 24 - rect.left;
    const y = (point?.y ?? rect.top + 28) - rect.top;
    return {
        getBoundingClientRect: () => {
            const current = field.getBoundingClientRect();
            return new DOMRect(current.left + x, current.top + y - 16, 0, 24);
        },
        contextElement: field,
    };
};

const trimSelection = (raw: string, rawStart: number) => {
    const text = raw.trim();
    const start = rawStart + (raw.length - raw.trimStart().length);
    return { text, start, end: start + text.length };
};

export const SelectionActions = ({
    text,
    language,
    explainIn,
    translateInto,
    rewrite,
    getUsage,
    onLimit,
    className,
    children,
}: Props) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const layerRef = useRef<HTMLDivElement>(null);
    const [selection, setSelection] = useState<Selection>();
    const [mode, setMode] = useState<Mode>('menu');
    // Suggestions found for a selection, by its position. They are for this text only.
    const suggestionsRef = useRef(new Map<string, string[]>());

    const close = () => {
        setSelection(undefined);
        setMode('menu');
    };

    useEffect(() => {
        suggestionsRef.current.clear();
        close();
    }, [text]);

    const isOpen = selection !== undefined;

    useEffect(() => {
        if (!isOpen) {
            return;
        }
        const handlePointerDown = (event: PointerEvent) => {
            if (!(event.target instanceof Node && layerRef.current?.contains(event.target))) {
                close();
            }
        };
        const handleKeyDown = (event: globalThis.KeyboardEvent) => {
            if (event.key === 'Escape') {
                close();
            }
        };
        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen]);

    // Follows the anchor as the page resizes or scrolls and as the card grows, and keeps it on screen.
    const { reference, floating, position } = usePopper({
        isOpen,
        originalPlacement: 'bottom-start',
        availablePlacements: ['bottom-start', 'top-start'],
        availableSize: true,
        offset: MARGIN,
    });
    const anchor = selection?.anchor;
    useLayoutEffect(() => {
        if (anchor) {
            reference?.(anchor);
        }
    }, [anchor, reference]);

    const range = selection?.range;
    useEffect(() => {
        if (!range || typeof CSS === 'undefined' || !('highlights' in CSS)) {
            return;
        }
        // oxlint-disable-next-line compat/compat -- checked above; without it the words are only marked while selected
        CSS.highlights.set(HIGHLIGHT_NAME, new Highlight(range));
        return () => {
            CSS.highlights.delete(HIGHLIGHT_NAME);
        };
    }, [range]);

    const canLookUp = (selected: string) => isLookupCandidate(selected);
    const canRewrite = (selected: string) => rewrite !== undefined && isRewriteCandidate(selected);

    const readSelection = (target: EventTarget, point?: { x: number; y: number }): Selection | undefined => {
        if (target instanceof HTMLTextAreaElement) {
            const { selectionStart, selectionEnd, value } = target;
            const trimmed = trimSelection(value.slice(selectionStart, selectionEnd), selectionStart);
            if (!canLookUp(trimmed.text)) {
                return undefined;
            }
            return { ...trimmed, anchor: getFieldAnchor(target, point) };
        }

        const container = containerRef.current;
        const native = window.getSelection();
        if (!container || !native) {
            return undefined;
        }
        if (native.isCollapsed) {
            const word = target instanceof Element ? target.closest(WORD_SELECTOR) : null;
            if (!word || !container.contains(word)) {
                return undefined;
            }
            native.selectAllChildren(word);
        }
        if (native.rangeCount === 0) {
            return undefined;
        }
        const range = native.getRangeAt(0).cloneRange();
        if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) {
            return undefined;
        }
        const before = document.createRange();
        before.selectNodeContents(container);
        before.setEnd(range.startContainer, range.startOffset);
        const trimmed = trimSelection(range.toString(), before.toString().length);
        // The positions are only good when the container shows the text and nothing else.
        if (text.slice(trimmed.start, trimmed.end) !== trimmed.text) {
            return undefined;
        }
        if (!canLookUp(trimmed.text) && !canRewrite(trimmed.text)) {
            return undefined;
        }
        return { ...trimmed, anchor: getRangeAnchor(range, container, point), range };
    };

    const handleSelectionEnd = (target: EventTarget, point?: { x: number; y: number }) => {
        // Events from the menu and the cards are not a new selection.
        if (target instanceof Node && layerRef.current?.contains(target)) {
            return;
        }
        // Let the browser finish updating the selection first.
        setTimeout(() => {
            setMode('menu');
            setSelection(readSelection(target, point));
        }, 0);
    };

    // Listened to natively: the wrapper is not interactive itself, it only watches selections made inside it.
    const handleSelectionEndRef = useRef(handleSelectionEnd);
    handleSelectionEndRef.current = handleSelectionEnd;
    useEffect(() => {
        const container = containerRef.current;
        if (!container) {
            return;
        }
        // A selection can be dragged out of the container: what counts is where it started.
        let startedInside: EventTarget | null = null;
        const handleMouseDown = (event: globalThis.MouseEvent) => {
            startedInside = event.target;
        };
        const handleMouseUp = (event: globalThis.MouseEvent) => {
            const started = startedInside;
            startedInside = null;
            if (!started || !event.target) {
                return;
            }
            const endedInside = event.target instanceof Node && container.contains(event.target);
            handleSelectionEndRef.current(endedInside ? event.target : started, {
                x: event.clientX,
                y: event.clientY,
            });
        };
        const handleKeyUp = (event: globalThis.KeyboardEvent) => {
            if (event.target && (event.shiftKey || event.key === 'Shift')) {
                handleSelectionEndRef.current(event.target);
            }
        };
        container.addEventListener('mousedown', handleMouseDown);
        document.addEventListener('mouseup', handleMouseUp);
        container.addEventListener('keyup', handleKeyUp);
        return () => {
            container.removeEventListener('mousedown', handleMouseDown);
            document.removeEventListener('mouseup', handleMouseUp);
            container.removeEventListener('keyup', handleKeyUp);
        };
    }, []);

    const renderLayer = (current: Selection) => {
        if (mode === 'menu') {
            return (
                <div
                    ref={floating}
                    role="toolbar"
                    aria-label={c('Label').t`Selected text`}
                    className="translate-selection__menu fixed flex flex-nowrap gap-1 p-1 radius-12 border lumo-border lumo-bg-panel-elevated lumo-elevation-2"
                    style={position}
                >
                    {canLookUp(current.text) && (
                        <Button
                            size="small"
                            shape="ghost"
                            className="inline-flex flex-nowrap items-center gap-1"
                            // Keep the selection: a mousedown on the button would clear it.
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => setMode('lookup')}
                        >
                            <IconSearch size={3.5} />
                            {c('Action').t`Look up`}
                        </Button>
                    )}
                    {canRewrite(current.text) && (
                        <Button
                            size="small"
                            shape="ghost"
                            className="inline-flex flex-nowrap items-center gap-1"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => setMode('rewrite')}
                        >
                            <IconPenSparkle size={3.5} />
                            {c('Action').t`Rewrite`}
                        </Button>
                    )}
                </div>
            );
        }

        const cardLabel = mode === 'lookup' ? c('Title').t`Word details` : c('Title').t`Rewrite the selected text`;
        const suggestionsKey = `${current.start}:${current.end}`;
        return (
            // Non-modal: the page stays usable, and Escape or a click outside closes it.
            <dialog
                ref={floating}
                open
                aria-label={cardLabel}
                className="translate-selection__card fixed flex flex-column flex-nowrap gap-3 p-4 radius-12 border lumo-border lumo-bg-panel-elevated lumo-elevation-3 overflow-auto"
                style={position}
            >
                <Button
                    icon
                    shape="ghost"
                    size="small"
                    className="absolute top-0 right-0 m-2"
                    onClick={close}
                    aria-label={c('Action').t`Close`}
                >
                    <IconX />
                </Button>
                {mode === 'lookup' && (
                    <WordInsightCard
                        word={current.text}
                        text={text}
                        offset={current.start}
                        language={language}
                        explainIn={explainIn}
                        translateInto={translateInto}
                        getUsage={getUsage}
                        onLimit={() => {
                            close();
                            onLimit();
                        }}
                    />
                )}
                {mode === 'rewrite' && rewrite && (
                    <RewriteCard
                        request={{
                            sourceText: rewrite.sourceText,
                            translation: text,
                            selection: { start: current.start, end: current.end },
                            source: rewrite.source,
                            target: rewrite.target,
                        }}
                        explainIn={explainIn}
                        knownSuggestions={suggestionsRef.current.get(suggestionsKey)}
                        onSuggestions={(suggestions) => suggestionsRef.current.set(suggestionsKey, suggestions)}
                        onDone={(translation) => {
                            close();
                            rewrite.onDone(translation);
                        }}
                        getUsage={getUsage}
                        onLimit={() => {
                            close();
                            onLimit();
                        }}
                    />
                )}
            </dialog>
        );
    };

    return (
        <div ref={containerRef} className={className}>
            {children}
            {selection && createPortal(<div ref={layerRef}>{renderLayer(selection)}</div>, document.body)}
        </div>
    );
};
