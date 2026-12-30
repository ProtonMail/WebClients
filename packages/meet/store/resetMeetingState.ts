import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';

import type { MeetState } from './rootReducer';
import { resetBackgroundEffectStatus } from './slices/backgroundSlice';
import { resetBreakoutRooms, stopBreakoutCountdown } from './slices/breakoutRoomsSlice';
import { resetChatAndReactions } from './slices/chatAndReactionsSlice';
import { resetConnection } from './slices/connectionSlice';
import { resetCpuLoad } from './slices/cpuLoadSlice';
import { resetCurrentMeeting, stopMeetingDurationTimer } from './slices/currentMeeting';
import { resetLayout } from './slices/layoutSlice';
import { resetMeetingInfoModel } from './slices/meetingInfoModel';
import { clearMeetingSnackbars } from './slices/meetingSnackbarsSlice';
import { resetNetworkLoad } from './slices/networkLoadSlice';
import { resetAgentParticipants } from './slices/participants/agentParticipantsSlice';
import { resetParticipants } from './slices/participants/participantsSlice';
import { resetSortedParticipants } from './slices/participants/sortedParticipantsSlice';
import { resetRecordingStatus } from './slices/recordingStatusSlice';
import { resetScreenShareStatus } from './slices/screenShareStatusSlice';
import { resetWaitingRoomSetting } from './slices/settings';
import { resetUiState, setJoinError } from './slices/uiStateSlice';
import { resetWaitingRoom } from './slices/waitingRoomSlice';
import { resetWhiteboard } from './slices/whiteboardSlice';

export const resetMeetingState =
    (): ThunkAction<void, MeetState, ProtonThunkArguments, UnknownAction> => (dispatch) => {
        dispatch(resetRecordingStatus());
        dispatch(stopMeetingDurationTimer());
        dispatch(resetCurrentMeeting());
        dispatch(resetMeetingInfoModel());
        dispatch(resetChatAndReactions());
        dispatch(clearMeetingSnackbars());
        dispatch(resetUiState());
        dispatch(setJoinError(null));
        dispatch(resetLayout());
        dispatch(resetConnection());
        dispatch(resetParticipants());
        dispatch(resetAgentParticipants());
        dispatch(resetSortedParticipants());
        dispatch(resetScreenShareStatus());
        dispatch(resetWaitingRoom());
        dispatch(resetWaitingRoomSetting());
        dispatch(resetBackgroundEffectStatus());
        dispatch(resetCpuLoad());
        dispatch(resetNetworkLoad());
        dispatch(resetWhiteboard());
        dispatch(stopBreakoutCountdown());
        dispatch(resetBreakoutRooms());
    };
