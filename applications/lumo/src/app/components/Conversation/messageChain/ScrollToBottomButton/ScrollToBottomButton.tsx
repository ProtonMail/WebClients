import React, { useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';

import { LumoIcon } from '../../../LumoIcon/LumoIcon';

import './ScrollToBottomButton.scss';

export const ScrollToBottomButton = ({
    onClick,
    show,
    composerContainerRef,
    floatingContent,
}: {
    onClick: () => void;
    show: boolean;
    composerContainerRef: React.RefObject<HTMLDivElement | null>;
    floatingContent?: React.ReactNode;
}) => {
    const floatingContainerRef = useRef<HTMLDivElement>(null);
    const [composerTopOffset, setComposerTopOffset] = useState(0);

    useEffect(() => {
        const updateComposerPosition = () => {
            if (composerContainerRef.current) {
                const rect = composerContainerRef.current.getBoundingClientRect();
                const parent = floatingContainerRef.current?.offsetParent;
                const parentBottom = parent?.getBoundingClientRect().bottom ?? rect.bottom;
                setComposerTopOffset(parentBottom - rect.top);
            }
        };

        updateComposerPosition();

        // Keep Answer now anchored to the composer when either the composer or the message viewport changes size.
        let resizeObserver: ResizeObserver | null = null;
        if (composerContainerRef.current) {
            resizeObserver = new ResizeObserver(updateComposerPosition);
            resizeObserver.observe(composerContainerRef.current);
            const messageViewport = floatingContainerRef.current?.offsetParent;
            if (messageViewport) {
                resizeObserver.observe(messageViewport);
            }
        }

        // Listen for scroll and resize events
        window.addEventListener('scroll', updateComposerPosition);
        window.addEventListener('resize', updateComposerPosition);

        return () => {
            window.removeEventListener('scroll', updateComposerPosition);
            window.removeEventListener('resize', updateComposerPosition);
            if (resizeObserver) {
                resizeObserver.disconnect();
            }
        };
    }, [composerContainerRef]);

    return (
        <>
            <div
                ref={floatingContainerRef}
                className="absolute w-full z-50 flex justify-center"
                style={{ bottom: `${composerTopOffset + 16}px`, insetInlineStart: 0, pointerEvents: 'none' }}
            >
                {floatingContent}
            </div>
            <div
                className="absolute bottom-0 left-0 z-50 flex justify-center w-full mb-2 transition-all duration-200 lumo-easing-standard"
                style={{
                    transform: show ? 'translateY(0)' : 'translateY(8px)',
                    opacity: show ? 1 : 0,
                    pointerEvents: 'none',
                }}
            >
                <Tooltip title={c('Action').t`Scroll to bottom`}>
                    <button
                        onClick={onClick}
                        className="scroll-to-bottom-button flex items-center justify-center border rounded-50 lumo-color-glyph lumo-bg-panel lumo-elevation-4 hover:shadow-norm cursor-pointer"
                        aria-label={c('Action').t`Scroll to bottom`}
                        style={{ pointerEvents: show ? 'auto' : 'none' }}
                    >
                        <LumoIcon name="ChevronDown" />
                    </button>
                </Tooltip>
            </div>
        </>
    );
};
