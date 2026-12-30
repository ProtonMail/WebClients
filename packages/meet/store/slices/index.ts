import { backgroundReducer } from './backgroundSlice';
import { breakoutRoomsReducer } from './breakoutRoomsSlice';
import { chatAndReactionsReducer } from './chatAndReactionsSlice';
import { connectionReducer } from './connectionSlice';
import { cpuLoadReducer } from './cpuLoadSlice';
import { currentMeetingReducer } from './currentMeeting';
import { customBackgroundsReducer } from './customBackgroundsSlice';
import { devToolsReducer } from './devToolsSlice';
import { deviceManagementReducer } from './deviceManagementSlice';
import { layoutReducer } from './layoutSlice';
import { meetAppStateReducer } from './meetAppStateSlice';
import { meetingInfoModelReducer } from './meetingInfoModel';
import { meetingSnackbarsReducer } from './meetingSnackbarsSlice';
import { meetingsReducer } from './meetings';
import { networkLoadReducer } from './networkLoadSlice';
import { agentParticipantsReducer } from './participants/agentParticipantsSlice';
import { participantsReducer } from './participants/participantsSlice';
import { sortedParticipantsReducer } from './participants/sortedParticipantsSlice';
import { recordingStatusReducer } from './recordingStatusSlice';
import { recordingsReducer } from './recordingsSlice';
import { screenShareStatusReducer } from './screenShareStatusSlice';
import { settingsReducer } from './settings';
import { uiStateReducer } from './uiStateSlice';
import { userSettingsReducer } from './userSettings';
import { meetUserReducer } from './userSlice';
import { waitingRoomReducer } from './waitingRoomSlice';
import { whiteboardReducer } from './whiteboardSlice';

export const meetReducers = {
    ...backgroundReducer,
    ...breakoutRoomsReducer,
    ...chatAndReactionsReducer,
    ...connectionReducer,
    ...cpuLoadReducer,
    ...devToolsReducer,
    ...deviceManagementReducer,
    ...layoutReducer,
    ...meetAppStateReducer,
    ...currentMeetingReducer,
    ...customBackgroundsReducer,
    ...meetingInfoModelReducer,
    ...meetingSnackbarsReducer,
    ...meetingsReducer,
    ...networkLoadReducer,
    ...participantsReducer,
    ...agentParticipantsReducer,
    ...sortedParticipantsReducer,
    ...userSettingsReducer,
    ...recordingsReducer,
    ...recordingStatusReducer,
    ...screenShareStatusReducer,
    ...settingsReducer,
    ...uiStateReducer,
    ...meetUserReducer,
    ...waitingRoomReducer,
    ...whiteboardReducer,
};
