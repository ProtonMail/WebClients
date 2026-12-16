import { useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectBreakoutSession, selectBreakoutSwitchTarget } from '@proton/meet/store/slices/breakoutRoomsSlice';

import { focusMeetingControlsToolbar } from '../../utils/focusMeetingControlsToolbar';
import { getBreakoutRoomLabel } from './getBreakoutRoomLabel';

const SwitchScreen = ({ message }: { message: string }) => {
    const screenRef = useRef<HTMLDivElement>(null);
    // Read while rendering, before the commit makes the meeting behind the screen inert and the browser blurs it
    const [previouslyFocused] = useState(() => document.activeElement);

    useEffect(() => {
        screenRef.current?.focus();

        return () => {
            if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
                previouslyFocused.focus();
            }
            if (document.activeElement === document.body) {
                focusMeetingControlsToolbar();
            }
        };
    }, [previouslyFocused]);

    return (
        <div
            ref={screenRef}
            tabIndex={-1}
            className="fixed inset-0 z-up bg-norm flex flex-column flex-nowrap items-center justify-center gap-4 p-4 outline-none"
        >
            <CircleLoader
                srLabelHidden
                aria-hidden="true"
                className="color-primary w-custom h-custom"
                style={{ '--w-custom': '2.5rem', '--h-custom': '2.5rem' }}
            />
            <p className="m-0 text-lg text-semibold text-center">{message}</p>
        </div>
    );
};

export const BreakoutSwitchOverlay = () => {
    const switchTarget = useMeetSelector(selectBreakoutSwitchTarget);
    const rooms = useMeetSelector(selectBreakoutSession)?.rooms ?? [];

    const getMessage = () => {
        if (!switchTarget) {
            return null;
        }
        if (switchTarget.roomName === null) {
            return c('Info').t`Returning to the main room…`;
        }
        const roomLabel = getBreakoutRoomLabel(rooms, switchTarget.roomName);
        return c('Info').t`Moving to ${roomLabel}…`;
    };

    const message = getMessage();

    // The live region stays mounted, so the overlay's text is announced when it appears
    return <div aria-live="polite">{message && <SwitchScreen message={message} />}</div>;
};
