import type { Ref, RefObject, TouchEvent } from 'react';
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Progress } from '@proton/atoms/Progress/Progress';
import { useReducedMotion } from '@proton/hooks/useReducedMotion';

import type { LayoutState, PageState } from '../hooks/useLayoutTranslation';
import { usePagePictures } from '../hooks/usePagePictures';
import type { LayoutClient } from '../layout/LayoutClient';
import type { PdfVersion } from '../layout/messages';
import { REST, chooseFollowedPage } from '../lib/following';
import type { PageEditing } from './PdfPage';
import { PdfPage } from './PdfPage';
import { IconChevronLeft, IconChevronRight } from './icons';

import './PdfBook.scss';

/** A turning sheet is made of upright strips, each bent a little further than the one before. */
const STRIPS = 8;
/** How long a page turns, in milliseconds */
const TURN = 650;
/** How often a book that follows the translation looks where to be */
const TICK = 250;
/** Several pages are turned in one go: this many sheets stand for them, each starting a little after the one before. */
const MAX_SHEETS = 4;
const SHEET_DELAY = 75;
const MIN_SWIPE = 40;

/** Books are upright, and their pages have one size. Slides, single pages and mixed sizes look wrong turning over. */
export const canBeBook = (pages: PageState[]) => {
    const ratios = pages.map(({ size: [width, height] }) => height / width);
    return pages.length > 1 && ratios.every((ratio) => ratio > 1.15 && Math.abs(ratio - ratios[0]) < 0.03);
};

const Strip = ({ picture, index }: { picture?: ImageBitmap; index: number }) => {
    const ref = useRef<HTMLCanvasElement>(null);
    useLayoutEffect(() => {
        const canvas = ref.current;
        if (canvas && picture?.width) {
            const width = picture.width / STRIPS;
            canvas.width = Math.ceil(width);
            canvas.height = picture.height;
            canvas
                .getContext('2d')
                ?.drawImage(picture, index * width, 0, width, picture.height, 0, 0, canvas.width, canvas.height);
        }
    }, [picture, index]);

    return (
        <div className="translate-book__strip" style={{ '--strip': index }}>
            <canvas ref={ref} className="translate-book__face" />
            <div className="translate-book__face translate-book__face--back" />
            {index + 1 < STRIPS && <Strip picture={picture} index={index + 1} />}
        </div>
    );
};

interface Turn {
    /** Tells one turn from the next, when the reader is faster than the paper. */
    id: number;
    from: number;
    to: number;
    /** The pages on the sheets that turn, in the order they do. */
    sheets: number[];
}

const getSheets = (from: number, to: number) => {
    const count = Math.min(Math.abs(to - from), MAX_SHEETS);
    const sheets = Array.from({ length: count }, (_, i) => Math.min(from, to) + i);
    return to > from ? sheets : sheets.reverse();
};

export interface PdfBookHandle {
    turn: (step: 1 | -1) => void;
}

interface TurnerProps {
    /** The page that is open, from 1. */
    page: number;
    total: number;
    onTurn: (step: 1 | -1) => void;
    isAnnounced: boolean;
    compact?: boolean;
}

export const PageTurner = ({ page, total, onTurn, isAnnounced, compact = false }: TurnerProps) => (
    <div
        className={clsx(
            'flex flex-nowrap items-center shrink-0 lumo-body-small lumo-color-glyph-mid text-nowrap',
            compact ? 'justify-space-between gap-1 p-1' : 'gap-3'
        )}
    >
        <Button
            icon
            shape="ghost"
            size="small"
            onClick={() => onTurn(-1)}
            disabled={page === 1}
            aria-label={c('Action').t`Previous page`}
        >
            <IconChevronLeft />
        </Button>
        <span aria-live={isAnnounced ? 'polite' : 'off'} className={clsx(compact && 'px-1 text-tabular-nums')}>
            {compact ? (
                <>
                    <span aria-hidden="true">
                        {page} / {total}
                    </span>
                    <span className="sr-only">{c('Info').t`Page ${page} of ${total}`}</span>
                </>
            ) : (
                c('Info').t`Page ${page} of ${total}`
            )}
        </span>
        <Button
            icon
            shape="ghost"
            size="small"
            onClick={() => onTurn(1)}
            disabled={page === total}
            aria-label={c('Action').t`Next page`}
        >
            <IconChevronRight />
        </Button>
    </div>
);

interface Props {
    state: LayoutState;
    version: PdfVersion;
    clientRef: RefObject<LayoutClient | undefined>;
    onPage?: (number: number, isChosen: boolean) => void;
    /**
     * The page another book is open at. This one then shows the same page, turning when the other does, and has no
     * controls of its own: the original beside its translation.
     */
    follows?: number;
    bare?: boolean;
    handle?: Ref<PdfBookHandle>;
    editing?: PageEditing;
}

export const PdfBook = ({ state, version, clientRef, onPage, follows, bare = false, handle, editing }: Props) => {
    const pages = state.pages!;
    const isDone = state.status === 'done';
    const isLed = follows !== undefined;
    const isCalm = useReducedMotion();
    const ref = useRef<HTMLDivElement>(null);
    const touchStart = useRef<number | undefined>(undefined);
    const [width, setWidth] = useState(0);
    const [open, setOpen] = useState(Math.min(follows ?? 0, pages.length - 1));
    const [turn, setTurn] = useState<Turn>();
    const [isFollowing, setIsFollowing] = useState(!isDone && !isLed);

    useEffect(() => {
        if (!ref.current) {
            return;
        }
        const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
        observer.observe(ref.current);
        return () => observer.disconnect();
    }, []);

    const nextUnfinished = pages.findIndex((page, number) => number > open && !page.isFinished);
    const wanted = [open - 1, open, open + 1, nextUnfinished, ...(isFollowing ? [0, 1, 2, 3] : [])]
        .concat(turn ? [turn.to, ...turn.sheets] : getSheets(open, Math.max(open, nextUnfinished)))
        .filter((number) => number >= 0 && number < pages.length);
    const getPicture = usePagePictures({ state, clientRef, version, wanted, width });

    const turnTo = useCallback(
        (from: number, to: number) => {
            setOpen(isCalm ? to : from);
            setTurn((last) =>
                isCalm ? undefined : { id: (last?.id ?? 0) + 1, from, to, sheets: getSheets(from, to) }
            );
        },
        [isCalm]
    );

    // Follows the translation where it is under way (`lib/following.ts`): while the open page waits for a slow request,
    // it goes on to where translations arrive, in one go however many pages it passes. At the end it goes back to the
    // beginning.
    const isFinished = pages[open].isFinished;
    /** When something last changed on each page: its picture, or the paragraph being translated and how far it is */
    const arrivalsRef = useRef(new Map<number, number>());
    const seenRef = useRef(pages);
    useEffect(() => {
        const seen = seenRef.current;
        const now = Date.now();
        pages.forEach((page, number) => {
            const before = seen[number];
            if (
                before &&
                (page.picture !== before.picture || page.place !== before.place || page.share !== before.share)
            ) {
                arrivalsRef.current.set(number, now);
            }
        });
        seenRef.current = pages;
    }, [pages]);
    const openedAtRef = useRef(Date.now());
    useEffect(() => {
        openedAtRef.current = Date.now();
    }, [open]);
    const followRef = useRef({ open, next: nextUnfinished, isOpenDone: isFinished, isTurning: !!turn });
    followRef.current = { open, next: nextUnfinished, isOpenDone: isFinished, isTurning: !!turn };
    const isWatching = isFollowing && !isDone && !isLed && version === 'translated';
    useEffect(() => {
        if (!isWatching) {
            return;
        }
        const timer = window.setInterval(() => {
            const { open: current, next, isOpenDone, isTurning } = followRef.current;
            if (isTurning) {
                return;
            }
            const page = chooseFollowedPage({
                open: current,
                openedAt: openedAtRef.current,
                now: Date.now(),
                arrivals: arrivalsRef.current,
                isOpenDone,
                next,
            });
            if (page !== current) {
                turnTo(current, page);
            }
        }, TICK);
        return () => window.clearInterval(timer);
    }, [isWatching, turnTo]);
    const canEnd = isFollowing && !turn && version === 'translated' && isDone;
    useEffect(() => {
        if (!canEnd) {
            return;
        }
        const timer = window.setTimeout(() => {
            setIsFollowing(false);
            if (open !== 0) {
                turnTo(open, 0);
            }
        }, REST);
        return () => window.clearTimeout(timer);
    }, [canEnd, open, turnTo]);

    // The reader can watch without having to scroll first.
    useEffect(() => {
        if (isFollowing) {
            ref.current?.parentElement?.scrollIntoView({ block: 'end', behavior: isCalm ? 'auto' : 'smooth' });
        }
    }, []);

    const shown = turn?.to ?? open;
    const onPageRef = useRef(onPage);
    onPageRef.current = onPage;
    useEffect(() => {
        onPageRef.current?.(shown, !isFollowing);
    }, [shown, isFollowing]);
    useEffect(() => {
        if (follows !== undefined && follows !== shown && follows < pages.length) {
            turnTo(shown, follows);
        }
    }, [follows]);

    const handleTurn = (step: 1 | -1) => {
        if (isLed) {
            return;
        }
        setIsFollowing(false);
        const from = turn?.to ?? open;
        const to = from + step;
        if (to >= 0 && to < pages.length) {
            turnTo(from, to);
        }
    };
    useImperativeHandle(handle, () => ({ turn: handleTurn }));
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            // In fields and choices, the arrow keys have a meaning of their own.
            const isInField =
                event.target instanceof Element && event.target.closest('input, textarea, select, [role]');
            if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !isInField) {
                handleTurn(event.key === 'ArrowRight' ? 1 : -1);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    });
    const handleTouchEnd = (event: TouchEvent) => {
        const distance = event.changedTouches[0].clientX - (touchStart.current ?? event.changedTouches[0].clientX);
        if (Math.abs(distance) > MIN_SWIPE) {
            handleTurn(distance < 0 ? 1 : -1);
        }
    };

    const isBack = turn !== undefined && turn.to < turn.from;
    // Turning on, the next page lies below. Turning back, the sheet comes down on the open page.
    const below = turn && !isBack ? turn.to : open;
    // From the bottom to the top: the first to turn on lies on top, and so does the last to turn back.
    const stack = turn?.sheets.map((number, order) => ({ number, order })) ?? [];
    if (!isBack) {
        stack.reverse();
    }
    const [pageWidth, pageHeight] = pages[0].size;
    const pageNumber = (turn?.to ?? open) + 1;
    const total = pages.length;

    return (
        <div className="translate-book-frame flex flex-column flex-nowrap items-center justify-center gap-3">
            <div
                ref={ref}
                className={clsx('translate-book', bare && 'translate-book--bare')}
                style={{
                    aspectRatio: `${pageWidth} / ${pageHeight}`,
                    '--book-ratio': pageWidth / pageHeight,
                    '--book-turn': `${TURN}ms`,
                }}
                onTouchStart={(event) => {
                    touchStart.current = event.touches[0].clientX;
                }}
                onTouchEnd={handleTouchEnd}
            >
                <div className="translate-book__page border lumo-border">
                    <PdfPage
                        key={below}
                        number={below}
                        page={pages[below]}
                        version={version}
                        picture={getPicture(below)}
                        // Not while a page turns over it
                        editing={turn ? undefined : editing}
                    />
                </div>
                {turn && <div className="translate-book__shade" />}
                {stack.map(({ number, order }) => (
                    <div
                        key={`${turn?.id}-${number}`}
                        className={`translate-book__sheet ${isBack ? 'translate-book__sheet--back' : ''}`}
                        style={{ '--book-delay': `${order * SHEET_DELAY}ms` }}
                        aria-hidden="true"
                        onAnimationEnd={(event) => {
                            // Its strips have animations of their own.
                            if (turn && event.target === event.currentTarget && order === stack.length - 1) {
                                setOpen(turn.to);
                                setTurn(undefined);
                            }
                        }}
                    >
                        <Strip picture={getPicture(number)} index={0} />
                    </div>
                ))}
            </div>
            {!isLed && !bare && (
                <>
                    <PageTurner page={pageNumber} total={total} onTurn={handleTurn} isAnnounced={!isFollowing} />
                    <div className="translate-book__progress" aria-hidden="true">
                        {!isDone && <Progress value={state.progress?.done ?? 0} max={state.progress?.total ?? 1} />}
                    </div>
                </>
            )}
        </div>
    );
};
