import type { RefObject } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcMeetPhone } from '@proton/icons/icons/IcMeetPhone';
import { IcThreeDotsVertical } from '@proton/icons/icons/IcThreeDotsVertical';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectCurrentBreakoutRoomName } from '@proton/meet/store/slices/breakoutRoomsSlice';
import { selectIsLocalScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';

import { CircleButton } from '../../atoms/CircleButton/CircleButton';
import { CloseButton } from '../../atoms/CloseButton/CloseButton';
import { useMeetContext } from '../../contexts/MeetContext';
import { useStableCallback } from '../../hooks/useStableCallback';
import { CameraButton } from '../CameraButton';
import { LeaveMeetingConfirmation } from '../LeaveMeetingPopup/LeaveMeetingConfirmation';
import { LeaveMeetingOptions } from '../LeaveMeetingPopup/LeaveMeetingOptions';
import { type LeaveMeetingAction, useLeaveMeetingAction } from '../LeaveMeetingPopup/leaveMeetingAction';
import {
    type EndMeetingError,
    getEndMeetingErrorMessage,
    useEndMeetingConfirmation,
} from '../LeaveMeetingPopup/useEndMeetingConfirmation';
import { MicrophoneButton } from '../MicrophoneButton';
import { MoreMenuSections } from '../ParticipantControls/MoreMenu/MoreMenuItems';
import { useMeetingActions } from '../ParticipantControls/MoreMenu/useMeetingActions';
import { ScreenShareButton } from '../ScreenShareButton';

interface LeaveConfirmation {
    endingMeeting: boolean;
    whileSharing: boolean;
}

type PictureInPictureMenu = 'more' | 'leave' | LeaveConfirmation;

const MENU_BY_LEAVE_MEETING_ACTION: Record<LeaveMeetingAction, PictureInPictureMenu> = {
    confirmLeave: { endingMeeting: false, whileSharing: false },
    chooseLeaveOrEnd: 'leave',
    confirmLeaveWhileSharing: { endingMeeting: false, whileSharing: true },
};

const circleButtonStyle = { paddingBlock: 0, paddingInline: 0, width: '2.5rem', height: '2.5rem' };

interface Props {
    moreButtonRef: RefObject<HTMLButtonElement | null>;
    onOpenChat: () => void;
}

export const PictureInPictureControls = ({ moreButtonRef, onOpenChat }: Props) => {
    const { handleLeave, isConnectionLost } = useMeetContext();
    const { raiseHand, chat } = useMeetingActions();
    const leaveMeetingAction = useLeaveMeetingAction();

    const isSharing = useMeetSelector(selectIsLocalScreenShare);
    const inBreakoutRoom = useMeetSelector(selectCurrentBreakoutRoomName) !== null;

    const [openMenu, setOpenMenu] = useState<PictureInPictureMenu | null>(null);
    const [endMeetingError, setEndMeetingError] = useState<EndMeetingError | null>(null);
    const leaveButtonRef = useRef<HTMLButtonElement>(null);
    const popoverRef = useRef<HTMLDivElement>(null);

    const { endMeetingLoading, confirmEndMeeting, closeEndMeetingConfirmation } = useEndMeetingConfirmation({
        leaveButtonRef,
        notifyError: setEndMeetingError,
    });

    if (endMeetingError === 'blocked' && !isConnectionLost) {
        setEndMeetingError(null);
    }

    const isLeaveDialogOpen = openMenu !== null && openMenu !== 'more';
    const leaveConfirmation = openMenu === null || typeof openMenu === 'string' ? null : openMenu;

    if (inBreakoutRoom && leaveConfirmation?.endingMeeting) {
        setOpenMenu(leaveConfirmation.whileSharing ? { endingMeeting: false, whileSharing: true } : null);
    }

    const showMenu = (menu: PictureInPictureMenu) => {
        flushSync(() => {
            setOpenMenu(menu);
            setEndMeetingError(null);
        });
        popoverRef.current?.focus();
    };

    const closeMenu = useStableCallback(() => {
        const trigger = openMenu === 'more' ? moreButtonRef.current : leaveButtonRef.current;
        flushSync(() => setOpenMenu(null));
        trigger?.focus();
    });

    const endMeetingErrorPanelRef = useCallback((panel: HTMLDivElement | null) => {
        popoverRef.current = panel;
        return () => {
            if (panel?.contains(panel.ownerDocument.activeElement)) {
                leaveButtonRef.current?.focus();
            }
            popoverRef.current = null;
        };
    }, []);

    useEffect(() => {
        const popover = popoverRef.current;

        if (!popover) {
            return;
        }

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') {
                return;
            }
            if (openMenu !== null) {
                closeMenu();
                return;
            }
            const focused = popover.ownerDocument.activeElement;
            if (popover.contains(focused) || focused === leaveButtonRef.current) {
                setEndMeetingError(null);
            }
        };

        popover.ownerDocument.addEventListener('keydown', handleKeyDown);

        return () => {
            popover.ownerDocument.removeEventListener('keydown', handleKeyDown);
        };
    }, [openMenu, endMeetingError, closeMenu]);

    const handleLeaveClick = () => {
        if (isLeaveDialogOpen) {
            closeMenu();
        } else {
            showMenu(MENU_BY_LEAVE_MEETING_ACTION[leaveMeetingAction]);
        }
    };

    return (
        <div className="picture-in-picture-controls relative shrink-0 flex items-center gap-1 py-4">
            <MicrophoneButton size={5} buttonStyle={circleButtonStyle} showWarningIndicator={false} />
            <CameraButton size={5} buttonStyle={circleButtonStyle} showWarningIndicator={false} />
            <ScreenShareButton size={5} buttonStyle={circleButtonStyle} />
            <CircleButton
                anchorRef={moreButtonRef}
                IconComponent={IcThreeDotsVertical}
                variant={openMenu === 'more' ? 'active' : 'default'}
                onClick={() => (openMenu === 'more' ? closeMenu() : showMenu('more'))}
                ariaLabel={c('Alt').t`More options`}
                ariaExpanded={openMenu === 'more'}
                ariaHasPopup="dialog"
                size={5}
                buttonStyle={circleButtonStyle}
            />
            <Button
                ref={leaveButtonRef}
                className="leave-button rounded-full border-none shrink-0 px-0 w-custom h-custom"
                style={{ '--w-custom': '3.5rem', '--h-custom': '2.5rem' }}
                onClick={handleLeaveClick}
                aria-label={c('Alt').t`Leave Meeting`}
                aria-expanded={isLeaveDialogOpen}
                aria-haspopup="dialog"
            >
                <IcMeetPhone size={5} />
            </Button>

            {openMenu === 'more' && (
                <div
                    ref={popoverRef}
                    role="dialog"
                    aria-label={c('Label').t`More options`}
                    tabIndex={-1}
                    className="picture-in-picture-menu meet-dropdown border border-card flex flex-column flex-nowrap items-start gap-0.5 py-3 px-2 outline-none"
                >
                    <MoreMenuSections
                        toggles={[]}
                        actions={[raiseHand, { ...chat, onClick: onOpenChat }]}
                        onClose={closeMenu}
                    />
                </div>
            )}

            {openMenu === 'leave' && (
                <div
                    ref={popoverRef}
                    role="dialog"
                    aria-label={c('Label').t`Leave meeting options`}
                    tabIndex={-1}
                    className="picture-in-picture-menu picture-in-picture-leave-menu pt-2 px-4 pb-4 flex flex-column flex-nowrap gap-2 outline-none"
                >
                    <LeaveMeetingOptions
                        onClose={closeMenu}
                        onEndMeeting={() => showMenu({ endingMeeting: true, whileSharing: isSharing })}
                        onLeaveMeeting={() => showMenu({ endingMeeting: false, whileSharing: isSharing })}
                        endMeetingLoading={endMeetingLoading}
                    />
                </div>
            )}

            {leaveConfirmation && (
                <LeaveMeetingConfirmation
                    {...leaveConfirmation}
                    endMeetingLoading={endMeetingLoading}
                    onClose={() => closeEndMeetingConfirmation(closeMenu)}
                    onLeave={handleLeave}
                    onEndMeeting={() => confirmEndMeeting(() => setOpenMenu(null))}
                />
            )}

            {endMeetingError && openMenu === null && (
                <div
                    ref={endMeetingErrorPanelRef}
                    className="picture-in-picture-menu picture-in-picture-leave-menu flex flex-nowrap items-center gap-2 py-2 pl-4 pr-2"
                >
                    <p role="alert" className="m-0 flex-1 text-sm color-danger">
                        {getEndMeetingErrorMessage(endMeetingError)}
                    </p>
                    <CloseButton onClose={() => setEndMeetingError(null)} />
                </div>
            )}
        </div>
    );
};
