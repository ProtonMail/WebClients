import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { useRoomContext } from '@livekit/components-react';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import useLoading from '@proton/hooks/useLoading';
import { IcMeetPhone } from '@proton/icons/icons/IcMeetPhone';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectHasAnotherAdmin,
    selectHostIsPresent,
    selectIsLocalParticipantAdmin,
    selectIsLocalParticipantHost,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { selectTotalParticipantCount } from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { selectIsLocalScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import {
    MeetingSideBars,
    PopUpControls,
    selectPopupState,
    setPopupStateValue,
    togglePopupState,
    toggleSideBarState,
} from '@proton/meet/store/slices/uiStateSlice';
import { useFlag } from '@proton/unleash/useFlag';

import { CloseButton } from '../../atoms/CloseButton/CloseButton';
import { useMeetContext } from '../../contexts/MeetContext';
import { useNotifyError } from '../../hooks/useNotifyError';
import { getRemoteWhiteboardHolders } from '../../hooks/whiteboard/whiteboardHolders';
import { getWhiteboardSession } from '../../hooks/whiteboard/whiteboardSession';
import { EndMeetingWarningModal } from '../EndMeetingWarningModal/EndMeetingWarningModal';
import {
    LeaveMeetingWarningModal,
    type WhiteboardDeletion,
} from '../LeaveMeetingWarningModal/LeaveMeetingWarningModal';
import { ScreenShareLeaveWarningModal } from '../ScreenShareLeaveWarningModal/ScreenShareLeaveWarningModal';

import './LeaveMeetingPopup.scss';

export const LeaveMeetingPopup = () => {
    const dispatch = useMeetDispatch();
    const room = useRoomContext();
    const allowNewHostAssignment = useFlag('MeetAllowNewHostAssignment');

    const { anchorRef } = usePopperAnchor<HTMLButtonElement>();
    const { handleEndMeeting, handleLeave, isConnectionLost } = useMeetContext();
    const notifyError = useNotifyError();
    const endMeetingBlockedReasonId = useId();
    const isLocalScreenShare = useMeetSelector(selectIsLocalScreenShare);
    const totalParticipantCount = useMeetSelector(selectTotalParticipantCount);
    const hasAnotherAdmin = useMeetSelector(selectHasAnotherAdmin);
    const hostIsPresent = useMeetSelector(selectHostIsPresent);
    const isLocalParticipantHost = useMeetSelector(selectIsLocalParticipantHost);
    const isLocalParticipantAdmin = useMeetSelector(selectIsLocalParticipantAdmin);

    const { viewportWidth } = useActiveBreakpoint();
    const isXSmallScreen = viewportWidth.xsmall;

    const popupState = useMeetSelector(selectPopupState);
    const [loadingEndMeeting, withLoadingEndMeeting] = useLoading();

    const [endingMeeting, setEndingMeeting] = useState(false);
    // Whether the confirmation of the end in progress is still open: the host can cancel it while the request runs.
    const endConfirmOpenRef = useRef(false);

    const handleButtonClick = () => {
        switch (true) {
            // If there is only one participant, regardless of the role, show the leave meeting participant modal
            case totalParticipantCount === 1:
                return dispatch(togglePopupState(PopUpControls.LeaveMeetingParticipant));

            // If the local participant is host and there is no other admin,
            // Or if the local participant is the only admin and the host is not present, show the selection dropdown
            case isLocalParticipantHost && !hasAnotherAdmin:
            case isLocalParticipantAdmin && !hasAnotherAdmin && !hostIsPresent:
                return dispatch(togglePopupState(PopUpControls.LeaveMeeting));
            // Screen share warning is handled within the dropdown for hosts/admins,
            // so this case only applies to regular participants who are screen sharing.
            case isLocalScreenShare:
                return dispatch(togglePopupState(PopUpControls.ScreenShareLeaveWarning));
            default:
                dispatch(togglePopupState(PopUpControls.LeaveMeetingParticipant));
        }
    };

    const handleClose = () => {
        dispatch(setPopupStateValue({ popup: PopUpControls.LeaveMeeting, value: false }));
    };

    const handleConfirm = (controls: PopUpControls) => {
        dispatch(setPopupStateValue({ popup: controls, value: false }));
        handleLeave();
    };

    const endMeetingBlockedReason = c('Info').t`You can end the meeting for everyone once you’re reconnected.`;

    const closeEndMeetingConfirm = (controls: PopUpControls) => {
        endConfirmOpenRef.current = false;
        dispatch(setPopupStateValue({ popup: controls, value: false }));
        setEndingMeeting(false);
    };

    const returnToMeeting = (controls: PopUpControls, reason: string) => {
        notifyError(reason);
        // The dialog's focus trap takes focus back while it is mounted, so it unmounts before the Leave button is focused.
        flushSync(() => closeEndMeetingConfirm(controls));
        anchorRef.current?.focus();
    };

    const handleEndMeetingConfirm = async (controls: PopUpControls) => {
        if (isConnectionLost) {
            returnToMeeting(controls, endMeetingBlockedReason);
            return;
        }
        endConfirmOpenRef.current = true;
        try {
            await withLoadingEndMeeting(handleEndMeeting);
        } catch {
            const reason = c('Error').t`The meeting could not be ended. Check your connection and try again.`;
            // After a cancel the host has moved on, maybe into a popup reopened with the same controls: leave it as it is.
            if (endConfirmOpenRef.current) {
                returnToMeeting(controls, reason);
            } else {
                notifyError(reason);
            }
            return;
        }
        if (endConfirmOpenRef.current) {
            closeEndMeetingConfirm(controls);
        }
    };

    // The board lives outside the store, so it is read as a confirmation opens: opening one renders this popup again.
    const session = getWhiteboardSession();
    const hasWhiteboardContent = session?.sync.getElements().some(({ isDeleted }) => !isDeleted) ?? false;
    const leavingDeletesWhiteboard = hasWhiteboardContent && getRemoteWhiteboardHolders(room).length === 0;
    const whiteboardReplacesScreenShareWarning = endingMeeting ? hasWhiteboardContent : leavingDeletesWhiteboard;

    const getLeaveWhiteboardDeletion = (): WhiteboardDeletion | null => {
        if (!leavingDeletesWhiteboard) {
            return null;
        }
        return totalParticipantCount === 1 ? 'lastInMeeting' : 'lastWithWhiteboard';
    };

    const renderLeaveWarning = (controls: PopUpControls) => (
        <LeaveMeetingWarningModal
            onClose={() => dispatch(setPopupStateValue({ popup: controls, value: false }))}
            onConfirm={() => handleConfirm(controls)}
            isHostOrAdmin={isLocalParticipantHost || isLocalParticipantAdmin}
            whiteboardDeletion={getLeaveWhiteboardDeletion()}
        />
    );

    const renderEndMeetingWarning = (controls: PopUpControls) => (
        <EndMeetingWarningModal
            onClose={() => closeEndMeetingConfirm(controls)}
            onConfirm={() => handleEndMeetingConfirm(controls)}
            loading={loadingEndMeeting}
            deletesWhiteboard={hasWhiteboardContent}
        />
    );

    const renderScreenShareWarning = () => {
        if (whiteboardReplacesScreenShareWarning) {
            return endingMeeting
                ? renderEndMeetingWarning(PopUpControls.ScreenShareLeaveWarning)
                : renderLeaveWarning(PopUpControls.ScreenShareLeaveWarning);
        }
        return (
            <ScreenShareLeaveWarningModal
                onClose={() => closeEndMeetingConfirm(PopUpControls.ScreenShareLeaveWarning)}
                onConfirm={() => {
                    const handlerFunction = endingMeeting ? handleEndMeetingConfirm : handleConfirm;
                    handlerFunction(PopUpControls.ScreenShareLeaveWarning);
                }}
                endingMeeting={endingMeeting}
            />
        );
    };

    return (
        <>
            <Button
                ref={anchorRef}
                className="leave-button border-none shrink-0 px-0 w-custom h-custom"
                style={{ '--w-custom': isXSmallScreen ? '3.5rem' : '6.875rem', '--h-custom': '3.5rem' }}
                pill={true}
                size="large"
                onClick={handleButtonClick}
                aria-label={c('Alt').t`Leave Meeting`}
                aria-expanded={popupState[PopUpControls.LeaveMeeting]}
                aria-haspopup="dialog"
            >
                {isXSmallScreen ? <IcMeetPhone size={6} /> : c('Action').t`Leave`}
            </Button>
            <Dropdown
                className="leave-meeting-popup meet-radius"
                isOpen={popupState[PopUpControls.LeaveMeeting]}
                anchorRef={anchorRef}
                onClose={handleClose}
                originalPlacement="top-start"
                availablePlacements={['top-start', 'top', 'top-end', 'bottom-start', 'bottom', 'bottom-end']}
                size={{ width: '24.5rem', maxWidth: '24.5rem' }}
                aria-label={c('Label').t`Leave meeting options`}
            >
                <div className="px-4 pb-4 pt-2 flex flex-column flex-nowrap gap-2">
                    <div className="w-full flex justify-end">
                        <CloseButton onClose={handleClose} />
                    </div>

                    <Button
                        className="danger border-none rounded-full w-full py-4 text-semibold"
                        onClick={() => {
                            setEndingMeeting(true);

                            const action = isLocalScreenShare
                                ? PopUpControls.ScreenShareLeaveWarning
                                : PopUpControls.EndMeeting;
                            dispatch(togglePopupState(action));
                        }}
                        disabled={loadingEndMeeting || isConnectionLost}
                        loading={loadingEndMeeting}
                        size="large"
                        aria-describedby={isConnectionLost ? endMeetingBlockedReasonId : undefined}
                    >
                        {c('Action').t`End meeting for all`}
                    </Button>
                    {isConnectionLost && (
                        <p id={endMeetingBlockedReasonId} className="m-0 text-sm color-weak text-center">
                            {endMeetingBlockedReason}
                        </p>
                    )}
                    <Button
                        className="secondary border-none rounded-full w-full py-4 text-semibold"
                        onClick={() => {
                            const action = isLocalScreenShare
                                ? PopUpControls.ScreenShareLeaveWarning
                                : PopUpControls.LeaveMeetingParticipant;
                            dispatch(togglePopupState(action));
                        }}
                        size="large"
                    >
                        {c('Action').t`Leave meeting`}
                    </Button>
                    {allowNewHostAssignment && totalParticipantCount > 1 && (
                        <Button
                            className="secondary border-none rounded-full w-full py-4 text-semibold"
                            onClick={() => {
                                dispatch(toggleSideBarState(MeetingSideBars.AssignHost));
                                handleClose();
                            }}
                            disabled={loadingEndMeeting}
                            size="large"
                        >
                            {c('Action').t`Assign new host`}
                        </Button>
                    )}
                </div>
            </Dropdown>
            {popupState[PopUpControls.ScreenShareLeaveWarning] && renderScreenShareWarning()}
            {popupState[PopUpControls.LeaveMeetingParticipant] &&
                renderLeaveWarning(PopUpControls.LeaveMeetingParticipant)}
            {popupState[PopUpControls.EndMeeting] && renderEndMeetingWarning(PopUpControls.EndMeeting)}
        </>
    );
};
