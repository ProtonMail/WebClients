import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import Dropdown from '@proton/components/components/dropdown/Dropdown';
import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import { IcMeetPhone } from '@proton/icons/icons/IcMeetPhone';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { selectTotalParticipantCount } from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { selectIsLocalScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import {
    MeetingSideBars,
    PopUpControls,
    selectPopupState,
    selectScreenShareWarningEndsMeeting,
    setPopupStateValue,
    setScreenShareWarningEndsMeeting,
    togglePopupState,
    toggleSideBarState,
} from '@proton/meet/store/slices/uiStateSlice';
import { useFlag } from '@proton/unleash/useFlag';

import { useMeetContext } from '../../contexts/MeetContext';
import { useNotifyError } from '../../hooks/useNotifyError';
import { LeaveMeetingConfirmation } from './LeaveMeetingConfirmation';
import { LeaveMeetingOptions } from './LeaveMeetingOptions';
import { type LeaveMeetingAction, useLeaveMeetingAction } from './leaveMeetingAction';
import { getEndMeetingErrorMessage, useEndMeetingConfirmation } from './useEndMeetingConfirmation';

import './LeaveMeetingPopup.scss';

const POPUP_BY_LEAVE_MEETING_ACTION: Record<LeaveMeetingAction, PopUpControls> = {
    confirmLeave: PopUpControls.LeaveMeetingParticipant,
    chooseLeaveOrEnd: PopUpControls.LeaveMeeting,
    confirmLeaveWhileSharing: PopUpControls.ScreenShareLeaveWarning,
};

export const LeaveMeetingPopup = () => {
    const dispatch = useMeetDispatch();
    const allowNewHostAssignment = useFlag('MeetAllowNewHostAssignment');

    const { anchorRef } = usePopperAnchor<HTMLButtonElement>();
    const { handleLeave } = useMeetContext();
    const notifyError = useNotifyError();
    const isLocalScreenShare = useMeetSelector(selectIsLocalScreenShare);
    const totalParticipantCount = useMeetSelector(selectTotalParticipantCount);
    const leaveMeetingAction = useLeaveMeetingAction();

    const { viewportWidth } = useActiveBreakpoint();
    const isXSmallScreen = viewportWidth.xsmall;

    const popupState = useMeetSelector(selectPopupState);

    const endingMeeting = useMeetSelector(selectScreenShareWarningEndsMeeting);
    const { endMeetingLoading, confirmEndMeeting, closeEndMeetingConfirmation } = useEndMeetingConfirmation({
        leaveButtonRef: anchorRef,
        notifyError: (error) => notifyError(getEndMeetingErrorMessage(error)),
    });

    const handleButtonClick = () => {
        dispatch(togglePopupState(POPUP_BY_LEAVE_MEETING_ACTION[leaveMeetingAction]));
    };

    const handleClose = () => {
        dispatch(setPopupStateValue({ popup: PopUpControls.LeaveMeeting, value: false }));
    };

    const handleConfirm = (controls: PopUpControls) => {
        dispatch(setPopupStateValue({ popup: controls, value: false }));
        handleLeave();
    };

    const closePopup = (controls: PopUpControls) => () => {
        dispatch(setPopupStateValue({ popup: controls, value: false }));
        dispatch(setScreenShareWarningEndsMeeting(false));
    };

    const renderConfirmation = (
        controls: PopUpControls,
        confirmation: { endingMeeting: boolean; whileSharing: boolean }
    ) => (
        <LeaveMeetingConfirmation
            {...confirmation}
            endMeetingLoading={endMeetingLoading}
            onClose={() => closeEndMeetingConfirmation(closePopup(controls))}
            onLeave={() => handleConfirm(controls)}
            onEndMeeting={() => confirmEndMeeting(closePopup(controls))}
        />
    );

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
                    <LeaveMeetingOptions
                        onClose={handleClose}
                        onEndMeeting={() => {
                            if (isLocalScreenShare) {
                                dispatch(setScreenShareWarningEndsMeeting(true));
                            }

                            const action = isLocalScreenShare
                                ? PopUpControls.ScreenShareLeaveWarning
                                : PopUpControls.EndMeeting;
                            dispatch(togglePopupState(action));
                        }}
                        onLeaveMeeting={() => {
                            const action = isLocalScreenShare
                                ? PopUpControls.ScreenShareLeaveWarning
                                : PopUpControls.LeaveMeetingParticipant;
                            dispatch(togglePopupState(action));
                        }}
                        endMeetingLoading={endMeetingLoading}
                        onAssignNewHost={
                            allowNewHostAssignment && totalParticipantCount > 1
                                ? () => {
                                      dispatch(toggleSideBarState(MeetingSideBars.AssignHost));
                                      handleClose();
                                  }
                                : undefined
                        }
                    />
                </div>
            </Dropdown>
            {popupState[PopUpControls.ScreenShareLeaveWarning] &&
                renderConfirmation(PopUpControls.ScreenShareLeaveWarning, { endingMeeting, whileSharing: true })}
            {popupState[PopUpControls.LeaveMeetingParticipant] &&
                renderConfirmation(PopUpControls.LeaveMeetingParticipant, {
                    endingMeeting: false,
                    whileSharing: false,
                })}
            {popupState[PopUpControls.EndMeeting] &&
                renderConfirmation(PopUpControls.EndMeeting, { endingMeeting: true, whileSharing: false })}
        </>
    );
};
