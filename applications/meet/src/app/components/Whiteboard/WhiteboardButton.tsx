import { useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { IcMeetWhiteboard } from '@proton/icons/icons/IcMeetWhiteboard';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { dismissWhiteboardStartedNotice, selectWhiteboardStartedBy } from '@proton/meet/store/slices/whiteboardSlice';

import { CircleButton } from '../../atoms/CircleButton/CircleButton';
import { useStableCallback } from '../../hooks/useStableCallback';
import { useWhiteboardControl } from '../../hooks/whiteboard/useWhiteboardControl';
import { isImeComposing } from '../../utils/isImeComposing';
import { WhiteboardStartedPopup } from './WhiteboardStartedPopup';

export const WhiteboardButton = () => {
    const dispatch = useMeetDispatch();
    const { isAvailable, isDisabledByHost, isStarted, isOpen, toggle, prefetch } = useWhiteboardControl();
    const startedBy = useMeetSelector(selectWhiteboardStartedBy);
    const buttonRef = useRef<HTMLButtonElement>(null);
    // A state, not a ref: the popup can appear in the same render as the button and needs the mounted element.
    const [anchorElement, setAnchorElement] = useState<HTMLDivElement | null>(null);
    const isNoticeShown = isAvailable && startedBy !== null;

    // The notice never takes focus, so Escape anywhere closes it, unless a menu, modal or side panel handled it.
    const dismissNoticeOnEscape = useStableCallback((event: KeyboardEvent) => {
        if (event.key !== 'Escape' || event.defaultPrevented || isImeComposing(event)) {
            return;
        }
        dispatch(dismissWhiteboardStartedNotice());
    });

    useEffect(() => {
        if (!isNoticeShown) {
            return;
        }
        document.addEventListener('keydown', dismissNoticeOnEscape);
        return () => document.removeEventListener('keydown', dismissNoticeOnEscape);
    }, [isNoticeShown, dismissNoticeOnEscape]);

    if (!isAvailable || !isStarted || isDisabledByHost) {
        return null;
    }

    const label = isOpen ? c('Action').t`Close whiteboard` : c('Action').t`Open whiteboard`;

    const getVariant = () => {
        if (isOpen) {
            return 'active';
        }
        if (isNoticeShown) {
            return 'highlight';
        }
        return 'default';
    };

    const closePopup = (action: () => void) => {
        action();
        buttonRef.current?.focus();
    };

    return (
        <div ref={setAnchorElement} className="flex">
            <CircleButton
                anchorRef={buttonRef}
                IconComponent={IcMeetWhiteboard}
                onClick={toggle}
                onPointerEnter={prefetch}
                onFocus={prefetch}
                variant={getVariant()}
                ariaLabel={label}
                tooltipTitle={label}
                tooltipDisabled={isNoticeShown}
            />
            {startedBy && anchorElement && (
                <WhiteboardStartedPopup
                    anchorElement={anchorElement}
                    identity={startedBy}
                    onView={() => closePopup(toggle)}
                    onClose={() => closePopup(() => dispatch(dismissWhiteboardStartedNotice()))}
                />
            )}
        </div>
    );
};
