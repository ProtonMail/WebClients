import React, { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import type { HandleEditMessage, HandleRegenerateMessage } from '../../../hooks/useLumoActions';
import type { SiblingInfo } from '../../../hooks/usePreferredSiblings';
import type { MessageLoadFailureMap } from '../../../redux/slices/messageLoadFailures';
import type { Attachment, ConversationId, Message } from '../../../types';
import { Role } from '../../../types';
import { MessageSkeleton } from '../../ConversationSkeleton';
import { ConversationDecrypting } from '../ConversationDecrypting';
import { MessageChainAutoScrollContext } from './MessageChainAutoScrollContext';
import { ScrollToBottomButton } from './ScrollToBottomButton/ScrollToBottomButton';
import { prepareSelectedContentForCopy } from './clipboard';
import { isLongTranscript } from './estimateMessageHeight';
import { AnswerNowButtonContainerContext } from './message/AssistantMessage/AnswerNowNotice';
import { MessageDecryptingStatus, isAwaitingDecryption } from './message/DecryptingMessage/DecryptingMessage';
import { MessageComponent } from './message/MessageComponent';
import { useMessageHeightMetrics } from './useMessageHeightMetrics';
import { useVirtualMessageChain } from './useVirtualMessageChain';
import type { ReadingPosition } from './virtualMessageChainAnchor';
import { readReadingAnchor } from './virtualMessageChainAnchor';
import { END_THRESHOLD } from './virtualMessageChainViewport';

import './MessageChainComponent.scss';

export type MessageChainComponentProps = {
    messageChainRef: React.MutableRefObject<HTMLDivElement | null>;
    sourcesContainerRef: React.MutableRefObject<HTMLDivElement | null>;
    messageChain: Message[];
    handleRegenerateMessage: HandleRegenerateMessage;
    handleEditMessage: HandleEditMessage;
    getSiblingInfo: (message: Message) => SiblingInfo;
    handleOpenSources: (message: Message) => void;
    handleOpenFiles: (message?: Message) => void;
    handleOpenFilePreview: (attachment: Attachment) => void;
    isGenerating?: boolean;
    onRetryPanelToggle?: (messageId: string, show: boolean, buttonRef?: HTMLElement) => void;
    composerContainerRef: React.RefObject<HTMLDivElement | null>;
    /** Extra classes for the scrollable message container (e.g. top spacing in minimal mode). */
    className?: string;
    conversationId?: ConversationId;
    messageLoadFailures?: MessageLoadFailureMap;
    virtualizeLongHistory?: boolean;
};

interface ScrollState {
    userHasScrolledUp: boolean;
}

type ScrollAction = { type: 'USER_SCROLLED_UP' } | { type: 'REACHED_BOTTOM' };

const scrollReducer = (state: ScrollState, action: ScrollAction): ScrollState => {
    switch (action.type) {
        case 'USER_SCROLLED_UP':
            return { userHasScrolledUp: true };
        case 'REACHED_BOTTOM':
            return { userHasScrolledUp: false };
        default:
            return state;
    }
};

// How long the message chain and DOM must be idle before we stop auto-scrolling on open.
// Remote pulls can trickle in messages and full bodies over many seconds.
const INITIAL_SCROLL_IDLE_MS = 1500;

const useAutoScroll = (
    messageChainRef: React.MutableRefObject<HTMLDivElement | null>,
    messageChain: Message[],
    isGenerating?: boolean,
    conversationId?: ConversationId,
    enabled = true
) => {
    const [scrollState, dispatch] = useReducer(scrollReducer, {
        userHasScrolledUp: false,
    });
    const userHasScrolledUpRef = useRef(scrollState.userHasScrolledUp);
    const isGeneratingRef = useRef(isGenerating);
    const isPointerDownRef = useRef(false);
    const lastObservedScrollTopRef = useRef(0);

    userHasScrolledUpRef.current = scrollState.userHasScrolledUp;
    isGeneratingRef.current = isGenerating;

    // Incremented on each button click to cancel any in-progress poll loop.
    const scrollPollGenerationRef = useRef(0);

    const markUserScrolledUp = useCallback(() => {
        scrollPollGenerationRef.current++;
        if (!userHasScrolledUpRef.current) {
            userHasScrolledUpRef.current = true;
            dispatch({ type: 'USER_SCROLLED_UP' });
        }
    }, []);

    const resumeFollowing = useCallback(() => {
        userHasScrolledUpRef.current = false;
        dispatch({ type: 'REACHED_BOTTOM' });
    }, []);

    const scrollToBottom = useCallback(
        (instant = false) => {
            const container = messageChainRef.current;
            if (!container) return;

            container.scrollTo({
                top: container.scrollHeight,
                behavior: instant ? 'instant' : 'smooth',
            });

            if (!instant) return;

            // Each button click gets a unique generation ID. The poll loop checks this on
            // every frame and exits immediately if a newer click has superseded it.
            const generation = ++scrollPollGenerationRef.current;
            let stableFrames = 0;
            let frameCount = 0;
            let lastScrollHeight = container.scrollHeight;

            // 10 consecutive frames with the same scrollHeight (~166ms at 60fps) means
            // all async content (tables, images, PrismAsync, lazy bundles) has settled.
            const STABLE_FRAMES_NEEDED = 10;
            // Hard cap: stop after 2 seconds regardless (120 frames @ 60fps).
            const MAX_FRAMES = 120;

            // ResizeObserver watches the element's rendered box size, which does NOT
            // change for overflow-y:auto containers when content inside grows. rAF
            // polling reads scrollHeight directly on every frame, catching every source
            // of height change without needing DOM events.
            const poll = () => {
                if (scrollPollGenerationRef.current !== generation || userHasScrolledUpRef.current) return;

                frameCount++;
                const currentScrollHeight = container.scrollHeight;
                container.scrollTo({ top: currentScrollHeight, behavior: 'instant' });

                if (currentScrollHeight !== lastScrollHeight) {
                    stableFrames = 0;
                    lastScrollHeight = currentScrollHeight;
                } else {
                    stableFrames++;
                }

                if (stableFrames >= STABLE_FRAMES_NEEDED || frameCount >= MAX_FRAMES) return;

                requestAnimationFrame(poll);
            };

            requestAnimationFrame(poll);
        },
        [messageChainRef]
    );

    const resumeAutoScroll = useCallback(() => {
        resumeFollowing();
        scrollToBottom(true);
    }, [resumeFollowing, scrollToBottom]);

    const scrollToBottomIfFollowing = useCallback(() => {
        if (!userHasScrolledUpRef.current) {
            scrollToBottom(true);
        }
    }, [scrollToBottom]);

    // Handle scroll - track position for floating scroll indicator (immediate response)
    const handleScroll = useCallback(() => {
        const container = messageChainRef.current;
        if (!container) return;

        const scrollTop = container.scrollTop;
        const isMovingUp = scrollTop < lastObservedScrollTopRef.current;
        const isMovingDown = scrollTop > lastObservedScrollTopRef.current;
        const isAtBottom = container.scrollHeight - scrollTop - container.clientHeight <= 1;

        // Layout changes and programmatic scrolling also emit scroll events. Only
        // consider an upward scrollbar drag user intent here; wheel, touch, and
        // keyboard intent are handled by their corresponding events below.
        if (isPointerDownRef.current && isMovingUp) {
            markUserScrolledUp();
        } else if (isAtBottom && isMovingDown && userHasScrolledUpRef.current) {
            resumeFollowing();
        }

        lastObservedScrollTopRef.current = scrollTop;
    }, [markUserScrolledUp, messageChainRef, resumeFollowing]);

    const previousGeneratingRef = useRef(isGenerating);
    const isInitialScrollPendingRef = useRef(true);
    const initialScrollIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const initialScrollRafRef = useRef<number | null>(null);
    const messageChainLengthRef = useRef(messageChain.length);
    const lastMessageId = messageChain.at(-1)?.id;

    messageChainLengthRef.current = messageChain.length;

    const clearInitialScrollIdleTimer = useCallback(() => {
        if (initialScrollIdleTimerRef.current) {
            clearTimeout(initialScrollIdleTimerRef.current);
            initialScrollIdleTimerRef.current = null;
        }
    }, []);

    const scheduleInitialScrollComplete = useCallback(() => {
        clearInitialScrollIdleTimer();
        initialScrollIdleTimerRef.current = setTimeout(() => {
            if (messageChainLengthRef.current === 0) {
                return;
            }
            isInitialScrollPendingRef.current = false;
        }, INITIAL_SCROLL_IDLE_MS);
    }, [clearInitialScrollIdleTimer]);

    const tryAutoScroll = useCallback(() => {
        if (userHasScrolledUpRef.current || messageChain.length === 0 || !messageChainRef.current) {
            return;
        }

        if (isInitialScrollPendingRef.current) {
            scrollToBottom(true);
            scheduleInitialScrollComplete();
            return;
        }

        if (isGeneratingRef.current) {
            messageChainRef.current.scrollTo({
                top: messageChainRef.current.scrollHeight,
                behavior: 'instant',
            });
        }
    }, [messageChain.length, messageChainRef, scheduleInitialScrollComplete, scrollToBottom]);

    const scheduleAutoScroll = useCallback(() => {
        if (initialScrollRafRef.current !== null) {
            return;
        }

        initialScrollRafRef.current = requestAnimationFrame(() => {
            initialScrollRafRef.current = null;
            tryAutoScroll();
        });
    }, [tryAutoScroll]);

    useEffect(() => {
        const wasGenerating = previousGeneratingRef.current;
        previousGeneratingRef.current = isGenerating;

        if (enabled && isGenerating && !wasGenerating) {
            isInitialScrollPendingRef.current = false;
            clearInitialScrollIdleTimer();
            resumeFollowing();
            scrollToBottom(true);
        }
    }, [clearInitialScrollIdleTimer, enabled, isGenerating, resumeFollowing, scrollToBottom]);

    useEffect(() => {
        const container = messageChainRef.current;
        if (!enabled || !container) return;

        lastObservedScrollTopRef.current = container.scrollTop;
        container.addEventListener('scroll', handleScroll, { passive: true });

        const handleWheel = (event: WheelEvent) => {
            if (event.deltaY < 0) {
                markUserScrolledUp();
            }
        };

        let previousTouchY: number | null = null;

        const handleTouchStart = (event: TouchEvent) => {
            previousTouchY = event.touches[0]?.clientY ?? null;
        };

        const handleTouchMove = (event: TouchEvent) => {
            const currentTouchY = event.touches[0]?.clientY;

            if (currentTouchY !== undefined && previousTouchY !== null && currentTouchY > previousTouchY) {
                markUserScrolledUp();
            }

            previousTouchY = currentTouchY ?? null;
        };

        const handleTouchEnd = () => {
            previousTouchY = null;
        };

        const handlePointerDown = () => {
            isPointerDownRef.current = true;
            lastObservedScrollTopRef.current = container.scrollTop;
        };

        const handlePointerUp = () => {
            isPointerDownRef.current = false;
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'ArrowUp' || event.key === 'PageUp' || event.key === 'Home') {
                markUserScrolledUp();
            }
        };

        container.addEventListener('wheel', handleWheel, { passive: true });
        container.addEventListener('touchstart', handleTouchStart, { passive: true });
        container.addEventListener('touchmove', handleTouchMove, { passive: true });
        container.addEventListener('touchend', handleTouchEnd, { passive: true });
        container.addEventListener('touchcancel', handleTouchEnd, { passive: true });
        container.addEventListener('pointerdown', handlePointerDown, { passive: true });
        container.addEventListener('keydown', handleKeyDown);
        window.addEventListener('pointerup', handlePointerUp, { passive: true });
        window.addEventListener('pointercancel', handlePointerUp, { passive: true });

        return () => {
            container.removeEventListener('scroll', handleScroll);
            container.removeEventListener('wheel', handleWheel);
            container.removeEventListener('touchstart', handleTouchStart);
            container.removeEventListener('touchmove', handleTouchMove);
            container.removeEventListener('touchend', handleTouchEnd);
            container.removeEventListener('touchcancel', handleTouchEnd);
            container.removeEventListener('pointerdown', handlePointerDown);
            container.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('pointerup', handlePointerUp);
            window.removeEventListener('pointercancel', handlePointerUp);
        };
    }, [enabled, handleScroll, markUserScrolledUp, messageChainRef]);

    useLayoutEffect(() => {
        if (!enabled) return;
        isInitialScrollPendingRef.current = true;

        return () => {
            scrollPollGenerationRef.current++;
            clearInitialScrollIdleTimer();
            if (initialScrollRafRef.current !== null) {
                cancelAnimationFrame(initialScrollRafRef.current);
                initialScrollRafRef.current = null;
            }
        };
    }, [clearInitialScrollIdleTimer, conversationId, enabled]);

    // Scroll before paint when the chain changes (new messages from remote / IDB).
    useLayoutEffect(() => {
        if (enabled) tryAutoScroll();
    }, [conversationId, enabled, lastMessageId, messageChain.length, tryAutoScroll]);

    // Full message bodies, markdown, and images load after the chain length stabilizes.
    useEffect(() => {
        const container = messageChainRef.current;
        if (!enabled || !container) {
            return;
        }

        const observer = new MutationObserver(() => {
            scheduleAutoScroll();
        });

        observer.observe(container, {
            childList: true,
            subtree: true,
            characterData: true,
        });

        return () => observer.disconnect();
    }, [conversationId, enabled, messageChainRef, scheduleAutoScroll]);

    return {
        userHasScrolledUp: scrollState.userHasScrolledUp,
        resumeAutoScroll,
        scrollToBottomIfFollowing,
    };
};

export const MessageChainComponent = ({
    messageChain,
    messageChainRef,
    handleRegenerateMessage,
    handleEditMessage,
    getSiblingInfo,
    isGenerating,
    sourcesContainerRef,
    handleOpenSources,
    handleOpenFiles,
    handleOpenFilePreview,
    onRetryPanelToggle,
    composerContainerRef,
    className,
    conversationId,
    messageLoadFailures,
    virtualizeLongHistory = false,
}: MessageChainComponentProps) => {
    const newMessageRef = useRef<HTMLDivElement | null>(null);
    const [answerNowButtonContainer, setAnswerNowButtonContainer] = useState<HTMLDivElement | null>(null);

    useEffect(() => {
        const container = messageChainRef.current;
        if (!container) {
            return;
        }

        const handleCopy = (event: ClipboardEvent) => {
            if (!event.clipboardData) {
                return;
            }

            const selection = container.ownerDocument.getSelection();
            const clipboardContent = selection && prepareSelectedContentForCopy(selection, container);
            if (!clipboardContent) {
                return;
            }

            event.preventDefault();
            event.clipboardData.setData('text/plain', clipboardContent.plainText);
            event.clipboardData.setData('text/html', clipboardContent.html);
        };

        const ownerDocument = container.ownerDocument;
        ownerDocument.addEventListener('copy', handleCopy);
        return () => ownerDocument.removeEventListener('copy', handleCopy);
    }, [messageChainRef]);

    const { sampleRef, layout } = useMessageHeightMetrics(virtualizeLongHistory);
    // Keep the virtual layout after the switch, including on shorter sibling paths.
    const [virtualStart, setVirtualStart] = useState<ReadingPosition>();
    const initialPosition = virtualizeLongHistory ? virtualStart : undefined;
    const isVirtual = initialPosition !== undefined;
    const shouldStart =
        virtualizeLongHistory && !isVirtual && !!layout && isLongTranscript(messageChain, layout.metrics, isGenerating);
    const hasShownFullTranscript = useRef(false);
    const wasGenerating = useRef(isGenerating);
    // On first open, settle the rendering mode before mounting rows.
    const isSizing = virtualizeLongHistory && (!layout || (shouldStart && !hasShownFullTranscript.current));

    useLayoutEffect(() => {
        const startsReply = isGenerating && !wasGenerating.current;
        wasGenerating.current = isGenerating;
        if (!shouldStart) {
            if (!isSizing && !isVirtual) hasShownFullTranscript.current = true;
            return;
        }

        // An already-open transcript keeps its full rows for this commit so its anchor can be read before they unmount.
        const scroll = messageChainRef.current;
        const anchor =
            !isSizing &&
            !startsReply &&
            scroll &&
            scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop > END_THRESHOLD
                ? readReadingAnchor(scroll, messageChain, scroll.getBoundingClientRect().top)
                : undefined;
        setVirtualStart(anchor ?? { kind: 'following' });
    }, [isGenerating, isSizing, isVirtual, messageChain, messageChainRef, shouldStart]);

    const [isPrinting, setIsPrinting] = useState(false);

    useEffect(() => {
        if (!isVirtual) return;
        const beforePrint = () => flushSync(() => setIsPrinting(true));
        const afterPrint = () => setIsPrinting(false);

        window.addEventListener('beforeprint', beforePrint);
        window.addEventListener('afterprint', afterPrint);
        return () => {
            window.removeEventListener('beforeprint', beforePrint);
            window.removeEventListener('afterprint', afterPrint);
        };
    }, [isVirtual]);

    const virtual = useVirtualMessageChain(
        messageChain,
        messageChainRef,
        initialPosition,
        !!isGenerating,
        isPrinting,
        layout
    );
    const { userHasScrolledUp, resumeAutoScroll, scrollToBottomIfFollowing } = useAutoScroll(
        messageChainRef,
        messageChain,
        isGenerating,
        conversationId,
        !isSizing && !isVirtual && !shouldStart
    );
    const [hasNewContentBelow, setHasNewContentBelow] = useState(false);
    const hasNewContentBelowRef = useRef(false);

    useEffect(() => {
        const updateIndicator = (next: boolean) => {
            if (hasNewContentBelowRef.current === next) {
                return;
            }
            hasNewContentBelowRef.current = next;
            setHasNewContentBelow(next);
        };
        if (isVirtual || !isGenerating) {
            updateIndicator(false);
            return;
        }
        const container = messageChainRef.current;
        if (!container) {
            return;
        }
        let previousScrollHeight = container.scrollHeight;
        let frame: number | null = null;
        const checkForNewContent = () => {
            frame = null;
            const currentScrollHeight = container.scrollHeight;
            const isAtBottom = currentScrollHeight - container.scrollTop - container.clientHeight <= 100;
            if (isAtBottom) {
                updateIndicator(false);
            } else if (currentScrollHeight > previousScrollHeight) {
                updateIndicator(true);
            }
            previousScrollHeight = currentScrollHeight;
        };
        const scheduleCheck = () => {
            if (frame === null) {
                frame = requestAnimationFrame(checkForNewContent);
            }
        };
        const observer = new MutationObserver(scheduleCheck);
        observer.observe(container, { childList: true, subtree: true, characterData: true });
        container.addEventListener('scroll', scheduleCheck, { passive: true });
        return () => {
            observer.disconnect();
            container.removeEventListener('scroll', scheduleCheck);
            if (frame !== null) {
                cancelAnimationFrame(frame);
            }
        };
    }, [isGenerating, isVirtual, messageChainRef]);

    /** Render the same content for visible rows and the inert measurement slot. */
    const renderMessage = (message: Message, index: number, isMeasuring = false) => (
        <MessageComponent
            message={message}
            handleRegenerateMessage={handleRegenerateMessage}
            handleEditMessage={handleEditMessage}
            siblingInfo={getSiblingInfo(message)}
            messageChainRef={messageChainRef}
            sourcesContainerRef={sourcesContainerRef}
            handleOpenSources={handleOpenSources}
            handleOpenFiles={handleOpenFiles}
            handleOpenFilePreview={handleOpenFilePreview}
            messageChain={messageChain}
            newMessageRef={!isMeasuring && index === messageChain.length - 2 ? newMessageRef : undefined}
            isLastMessage={index === messageChain.length - 1}
            isGenerating={isGenerating || false}
            onRetryPanelToggle={onRetryPanelToggle}
        />
    );
    const virtualRows = isVirtual ? virtual.virtualizer.getVirtualItems() : [];
    const visibleRange = isVirtual ? virtual.virtualizer.range : null;
    const mountedIndexes = new Set(virtualRows.map((item) => item.index));
    const isOpening = isVirtual && !virtual.isPositioned && messageChain.length > 0;
    const showScrollIndicator = isVirtual ? virtual.showScrollIndicator : userHasScrolledUp || hasNewContentBelow;
    const showAnswerNow = Boolean(isGenerating && messageChain[messageChain.length - 1]?.answerNowPrompt);

    return (
        <AnswerNowButtonContainerContext.Provider value={answerNowButtonContainer}>
            <div className="relative flex flex-column flex-nowrap flex-1 min-h-0 reset4print">
                <div
                    ref={messageChainRef}
                    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keyboard users need to focus the transcript to scroll it.
                    tabIndex={isVirtual ? 0 : undefined}
                    data-rendering-mode={isPrinting ? 'print' : isVirtual ? 'virtual' : 'full'}
                    data-rendering-total={messageChain.length}
                    data-rendering-mounted={isSizing ? 0 : isVirtual ? virtualRows.length : messageChain.length}
                    data-rendering-first-row={visibleRange ? visibleRange.startIndex + 1 : undefined}
                    data-rendering-last-row={visibleRange ? visibleRange.endIndex + 1 : undefined}
                    data-rendering-measured={isVirtual ? virtual.virtualizer.itemSizeCache.size : undefined}
                    data-rendering-positioned={isVirtual ? virtual.isPositioned : undefined}
                    data-rendering-seeking={isVirtual ? virtual.renderedDuringSeek !== null : undefined}
                    className={`lumo-message-chain flex-1 min-h-0 px-8 overflow-y-auto reset4print${isVirtual ? ' lumo-message-chain--virtual' : ''}${className ? ` ${className}` : ''}`}
                >
                    {/* Virtual rows preserve their own scroll anchor when the poll changes height. */}
                    <MessageChainAutoScrollContext.Provider value={isVirtual ? undefined : scrollToBottomIfFollowing}>
                        {virtualizeLongHistory && (
                            <div className="lumo-message-chain__sizing" aria-hidden="true">
                                <span ref={sampleRef} className="lumo-body-medium">
                                    0
                                </span>
                            </div>
                        )}
                        {isSizing ? null : isVirtual ? (
                            <>
                                <div
                                    ref={virtual.columnRef}
                                    className="lumo-message-chain__virtual-list"
                                    data-positioned={virtual.isPositioned}
                                >
                                    {virtual.virtualizer.measurementsCache.map((item) => {
                                        const message = messageChain[item.index];
                                        const measuredWidth = virtual.getMeasuredWidth(message);
                                        if (!isPrinting && !mountedIndexes.has(item.index)) {
                                            return (
                                                <div
                                                    key={`gap-${message.id}`}
                                                    className="lumo-message-chain__gap"
                                                    data-measured-at-width={measuredWidth}
                                                    aria-hidden="true"
                                                    style={{ blockSize: item.size }}
                                                >
                                                    <MessageSkeleton role={message.role} reserved />
                                                    {virtual.messageToMeasure === message && (
                                                        <div
                                                            ref={virtual.setMeasurementElement}
                                                            className="lumo-message-chain__virtual-row lumo-message-chain__measurement"
                                                        >
                                                            {renderMessage(message, item.index, true)}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        }
                                        const isVisible =
                                            visibleRange &&
                                            item.index >= visibleRange.startIndex &&
                                            item.index <= visibleRange.endIndex;
                                        // A failed body load renders a real retry control and can grow with its copy.
                                        const isDecrypting =
                                            isAwaitingDecryption(message) && !messageLoadFailures?.[message.id];
                                        const isPlaceholder =
                                            !isPrinting &&
                                            (isDecrypting ||
                                                (virtual.renderedDuringSeek !== null &&
                                                    message.role !== Role.User &&
                                                    !isVisible &&
                                                    !virtual.renderedDuringSeek.has(message.id) &&
                                                    !(isGenerating && item.index === messageChain.length - 1)));
                                        return (
                                            <div
                                                key={isPlaceholder ? `placeholder-${message.id}` : item.key}
                                                ref={isPlaceholder ? undefined : virtual.virtualizer.measureElement}
                                                className="lumo-message-chain__virtual-row"
                                                data-index={item.index}
                                                data-measured-at-width={measuredWidth}
                                                data-scroll-placeholder={isPlaceholder || undefined}
                                                style={isPlaceholder ? { blockSize: item.size } : undefined}
                                            >
                                                {isPlaceholder ? (
                                                    <>
                                                        {isDecrypting && <MessageDecryptingStatus />}
                                                        <MessageSkeleton role={message.role} reserved />
                                                    </>
                                                ) : (
                                                    renderMessage(message, item.index)
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                                {isOpening && (
                                    <div className="lumo-message-chain__loading">
                                        <ConversationDecrypting />
                                    </div>
                                )}
                            </>
                        ) : (
                            messageChain.map((message, index) => (
                                <div key={message.id} className="lumo-message-chain__row" data-index={index}>
                                    {renderMessage(message, index)}
                                </div>
                            ))
                        )}
                    </MessageChainAutoScrollContext.Provider>
                </div>

                <ScrollToBottomButton
                    onClick={isVirtual ? virtual.scrollToLatest : resumeAutoScroll}
                    show={showScrollIndicator && !showAnswerNow}
                    composerContainerRef={composerContainerRef}
                    floatingContent={<div ref={setAnswerNowButtonContainer} />}
                />
            </div>
        </AnswerNowButtonContainerContext.Provider>
    );
};
