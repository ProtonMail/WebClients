import type { PayloadAction, ThunkAction, UnknownAction } from '@reduxjs/toolkit';
import { createSlice } from '@reduxjs/toolkit';

import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import {
    closeBreakoutsCall,
    getBreakoutsCall,
    openBreakoutsCall,
    sendBreakoutAnnouncementCall,
    updateBreakoutAssignmentsCall,
} from '@proton/shared/lib/api/meet';
import { HTTP_STATUS_CODE, SECOND } from '@proton/shared/lib/constants';

import type { ReportMeetError } from '../../hooks/useMeetErrorReporting';
import type {
    BreakoutAnnouncement,
    BreakoutHostVisit,
    BreakoutRoom,
    BreakoutSession,
    DecryptedBreakoutMetadata,
} from '../../utils/breakoutRooms';
import {
    decryptBreakoutRooms,
    encryptBreakoutAnnouncement,
    parseBreakoutsResponse,
    reportBreakoutError,
} from '../../utils/breakoutRooms';
import { encryptBreakoutLabelWithKey } from '../../utils/cryptoUtils';
import { getServerNow } from '../../utils/serverNow';
import type { MeetState } from '../rootReducer';
import type { MeetExtraThunkArguments } from '../store';
import { selectIsGuestAdmin, selectIsLocalParticipantAdminOrHost } from './participants/participantsSlice';

export interface BreakoutDraft {
    roomCountInput: string;
    labels: string[];
    mode: 'automatic' | 'manual';
    manualRoomIndexes: Record<string, number | null>;
    timerInput: string;
    allowReturnToMain: boolean;
}

export interface BreakoutRoomsState {
    draft: BreakoutDraft | null;
    session: BreakoutSession | null;
    lastPublishedAt: number | null;
    announcement: BreakoutAnnouncement | null;
    receivedAnnouncements: BreakoutAnnouncement[];
    lastAnnouncementSentAtMs: number | null;
    currentRoomName: string | null;
    switchingTo: { roomName: string | null } | null;
    leftRoomName: string | null;
    hostVisit: BreakoutHostVisit | null;
    countdownSecondsLeft: number | null;
    countdownTimer: number | null;
}

const initialState: BreakoutRoomsState = {
    draft: null,
    session: null,
    lastPublishedAt: null,
    announcement: null,
    receivedAnnouncements: [],
    lastAnnouncementSentAtMs: null,
    currentRoomName: null,
    switchingTo: null,
    leftRoomName: null,
    hostVisit: null,
    countdownSecondsLeft: null,
    countdownTimer: null,
};

export const BREAKOUT_COUNTDOWN_SECONDS = 60;

const isSameSession = (previousSession: BreakoutSession | null, rooms: BreakoutRoom[]) =>
    previousSession !== null && rooms.some(({ roomName }) => roomName === previousSession.rooms[0].roomName);

const slice = createSlice({
    name: 'breakoutRooms',
    initialState,
    reducers: {
        breakoutDraftChanged: (state, action: PayloadAction<BreakoutDraft>) => {
            state.draft = action.payload;
        },
        breakoutSessionFetched: (state, action: PayloadAction<BreakoutSession | null>) => {
            const session = action.payload;

            if (!session || !isSameSession(state.session, session.rooms)) {
                state.hostVisit = null;
            }

            if ((session?.myRoomName ?? null) !== state.leftRoomName) {
                state.leftRoomName = null;
            }

            state.session = session;
        },
        breakoutMetadataReceived: (state, action: PayloadAction<DecryptedBreakoutMetadata | null>) => {
            const metadata = action.payload;

            if (!metadata) {
                state.session = null;
                state.announcement = null;
                state.hostVisit = null;
                return;
            }

            if (state.lastPublishedAt !== null && metadata.publishedAt <= state.lastPublishedAt) {
                return;
            }

            const isFirstMetadataInRoom = state.lastPublishedAt === null;
            const previousSession = isSameSession(state.session, metadata.rooms) ? state.session : null;

            if (!previousSession) {
                state.hostVisit = null;
            }

            state.lastPublishedAt = metadata.publishedAt;
            state.session = {
                state: metadata.state,
                rooms: metadata.rooms,
                allowReturnToMain: metadata.allowReturnToMain,
                returnBy: metadata.returnBy,
                myRoomName: previousSession?.myRoomName ?? null,
                assignments: previousSession?.assignments ?? null,
            };

            const { announcement } = metadata;

            // An announcement the server sends again, under the same or a new ID, is not newer than the last one
            if (
                !announcement ||
                (state.lastAnnouncementSentAtMs !== null && announcement.sentAtMs <= state.lastAnnouncementSentAtMs)
            ) {
                return;
            }

            state.lastAnnouncementSentAtMs = announcement.sentAtMs;

            if (!isFirstMetadataInRoom) {
                state.announcement = announcement;
                state.receivedAnnouncements.push(announcement);
            }
        },
        currentBreakoutRoomChanged: (state, action: PayloadAction<string | null>) => {
            state.currentRoomName = action.payload;
            state.lastPublishedAt = null;
            state.announcement = null;
            state.receivedAnnouncements = [];
            state.lastAnnouncementSentAtMs = null;
        },
        breakoutSwitchStarted: (state, action: PayloadAction<string | null>) => {
            state.switchingTo = { roomName: action.payload };
        },
        breakoutSwitchFinished: (state) => {
            state.switchingTo = null;
        },
        breakoutRoomLeft: (state, action: PayloadAction<string>) => {
            state.leftRoomName = action.payload;
            if (state.hostVisit?.roomName === action.payload) {
                state.hostVisit = { roomName: null };
            }
        },
        breakoutRoomVisited: (state, action: PayloadAction<string | null>) => {
            state.hostVisit = { roomName: action.payload };
        },
        breakoutAnnouncementDismissed: (state) => {
            state.announcement = null;
        },
        breakoutCountdownTicked: (state, action: PayloadAction<number | null>) => {
            state.countdownSecondsLeft = action.payload;
        },
        breakoutCountdownTimerSet: (state, action: PayloadAction<number | null>) => {
            state.countdownTimer = action.payload;
        },
        resetBreakoutRooms: () => initialState,
    },
});

export const selectBreakoutReturnBy = (state: MeetState) => state.breakoutRooms.session?.returnBy ?? null;

export const stopBreakoutCountdown =
    (): ThunkAction<void, MeetState, unknown, UnknownAction> => (dispatch, getState) => {
        const { countdownTimer } = getState().breakoutRooms;

        if (countdownTimer) {
            clearTimeout(countdownTimer);
        }

        dispatch(slice.actions.breakoutCountdownTimerSet(null));
        dispatch(slice.actions.breakoutCountdownTicked(null));
    };

export const startBreakoutCountdown =
    (): ThunkAction<void, MeetState, unknown, UnknownAction> => (dispatch, getState) => {
        const tick = () => {
            const returnBy = selectBreakoutReturnBy(getState());
            const msLeft = returnBy === null ? 0 : returnBy * SECOND - getServerNow();
            const secondsLeft = Math.ceil(msLeft / SECOND);

            dispatch(
                slice.actions.breakoutCountdownTicked(
                    secondsLeft > 0 && secondsLeft <= BREAKOUT_COUNTDOWN_SECONDS ? secondsLeft : null
                )
            );

            if (msLeft <= 0) {
                dispatch(slice.actions.breakoutCountdownTimerSet(null));
                return;
            }

            const countdownMs = BREAKOUT_COUNTDOWN_SECONDS * SECOND;
            const msToNextTick = msLeft > countdownMs ? msLeft - countdownMs : msLeft % SECOND || SECOND;
            dispatch(slice.actions.breakoutCountdownTimerSet(window.setTimeout(tick, msToNextTick)));
        };

        tick();
    };

type BreakoutThunk<Result> = ThunkAction<Promise<Result>, MeetState, MeetExtraThunkArguments, UnknownAction>;

interface BreakoutRequest {
    meetingLinkName: string;
    decryptionKey: CryptoKey;
    reportMeetError: ReportMeetError;
}

const decryptSessionResponse = async ({ decryptionKey, reportMeetError }: BreakoutRequest, response: unknown) => {
    const parsed = parseBreakoutsResponse(response);

    if (!parsed.ok) {
        throw new Error(`Invalid breakout session response at ${parsed.field}`);
    }

    if (!parsed.value) {
        return null;
    }

    return { ...parsed.value, rooms: await decryptBreakoutRooms(decryptionKey, parsed.value.rooms, reportMeetError) };
};

export const fetchBreakoutSessionThunk =
    (request: BreakoutRequest): BreakoutThunk<void> =>
    async (dispatch, _getState, { api }) => {
        const response = await api<unknown>({ ...getBreakoutsCall(request.meetingLinkName), silence: true });

        dispatch(slice.actions.breakoutSessionFetched(await decryptSessionResponse(request, response)));
    };

export type OpenBreakoutSessionResult = 'opened' | 'alreadyOpen' | 'rateLimited';

export const openBreakoutSessionThunk =
    ({
        roomLabels,
        assignments,
        durationSeconds,
        allowReturnToMain,
        ...request
    }: BreakoutRequest & {
        roomLabels: string[];
        assignments: { participantUuid: string; roomIndex: number }[];
        durationSeconds: number | null;
        allowReturnToMain: boolean;
    }): BreakoutThunk<OpenBreakoutSessionResult> =>
    async (dispatch, _getState, { api }) => {
        const encryptedLabels = await Promise.all(
            roomLabels.map((label) => encryptBreakoutLabelWithKey(request.decryptionKey, label))
        );

        let response: unknown;
        try {
            response = await api<unknown>({
                ...openBreakoutsCall(request.meetingLinkName, {
                    Rooms: encryptedLabels.map((encryptedLabel) => ({ EncryptedLabel: encryptedLabel })),
                    Assignments: assignments.map(({ participantUuid, roomIndex }) => ({
                        ParticipantUUID: participantUuid,
                        RoomIndex: roomIndex,
                    })),
                    DurationSeconds: durationSeconds,
                    AllowReturnToMain: allowReturnToMain,
                }),
                silence: true,
                ignoreHandler: [HTTP_STATUS_CODE.TOO_MANY_REQUESTS],
            });
        } catch (error) {
            const { status } = getApiError(error);

            if (status === HTTP_STATUS_CODE.CONFLICT) {
                return 'alreadyOpen';
            }

            if (status === HTTP_STATUS_CODE.TOO_MANY_REQUESTS) {
                return 'rateLimited';
            }

            throw error;
        }

        dispatch(slice.actions.breakoutSessionFetched(await decryptSessionResponse(request, response)));

        return 'opened';
    };

export const updateBreakoutAssignmentsThunk =
    ({
        assignments,
        ...request
    }: BreakoutRequest & {
        assignments: { participantUuid: string; roomName: string | null }[];
    }): BreakoutThunk<void> =>
    async (dispatch, _getState, { api }) => {
        await api(
            updateBreakoutAssignmentsCall(request.meetingLinkName, {
                Assignments: assignments.map(({ participantUuid, roomName }) => ({
                    ParticipantUUID: participantUuid,
                    RoomName: roomName,
                })),
            })
        );

        // The assignments are saved, so a failed refresh is reported instead of failing the move
        await dispatch(fetchBreakoutSessionThunk(request)).catch(
            reportBreakoutError(request.reportMeetError, 'Breakout session could not be fetched after a move')
        );
    };

export type SendBreakoutAnnouncementResult = 'sent' | 'tooLong' | 'rateLimited';

// Slim-API's limit on EncryptedMessage, the ciphertext with its IV and tag
const BREAKOUT_ANNOUNCEMENT_MAX_ENCRYPTED_BYTES = 2048;

export const sendBreakoutAnnouncementThunk =
    ({
        meetingLinkName,
        decryptionKey,
        sessionRoomName,
        message,
    }: {
        meetingLinkName: string;
        decryptionKey: CryptoKey;
        sessionRoomName: string;
        message: string;
    }): BreakoutThunk<SendBreakoutAnnouncementResult> =>
    async (_dispatch, _getState, { api }) => {
        const encryptedMessage = await encryptBreakoutAnnouncement(decryptionKey, {
            message,
            sentAtMs: getServerNow(),
            sessionRoomName,
        });

        // Slim-API refuses a longer one with the same HTTP status as its other refusals
        if (Uint8Array.fromBase64(encryptedMessage).length > BREAKOUT_ANNOUNCEMENT_MAX_ENCRYPTED_BYTES) {
            return 'tooLong';
        }

        try {
            await api({
                ...sendBreakoutAnnouncementCall(meetingLinkName, { EncryptedMessage: encryptedMessage }),
                silence: true,
                ignoreHandler: [HTTP_STATUS_CODE.TOO_MANY_REQUESTS],
            });
        } catch (error) {
            if (getApiError(error).status === HTTP_STATUS_CODE.TOO_MANY_REQUESTS) {
                return 'rateLimited';
            }

            throw error;
        }

        return 'sent';
    };

export const closeBreakoutSessionThunk =
    ({ meetingLinkName }: { meetingLinkName: string }): BreakoutThunk<void> =>
    async (_dispatch, _getState, { api }) => {
        await api(closeBreakoutsCall(meetingLinkName));
    };

export const selectBreakoutDraft = (state: MeetState) => state.breakoutRooms.draft;
export const selectBreakoutSession = (state: MeetState) => state.breakoutRooms.session;
export const selectBreakoutAnnouncement = (state: MeetState) => state.breakoutRooms.announcement;
export const selectCurrentBreakoutRoomName = (state: MeetState) => state.breakoutRooms.currentRoomName;
export const selectIsBreakoutSwitching = (state: MeetState) => state.breakoutRooms.switchingTo !== null;
export const selectBreakoutSwitchTarget = (state: MeetState) => state.breakoutRooms.switchingTo;
export const selectBreakoutReceivedAnnouncements = (state: MeetState) => state.breakoutRooms.receivedAnnouncements;
export const selectBreakoutHostVisit = (state: MeetState) => state.breakoutRooms.hostVisit;
export const selectBreakoutLeftRoomName = (state: MeetState) => state.breakoutRooms.leftRoomName;
export const selectBreakoutSecondsLeft = (state: MeetState) => state.breakoutRooms.countdownSecondsLeft;
export const selectCanManageBreakoutRooms = (state: MeetState) =>
    selectIsLocalParticipantAdminOrHost(state) ||
    selectIsGuestAdmin(state) ||
    Boolean(state.breakoutRooms.session?.assignments);

export const {
    breakoutDraftChanged,
    breakoutSessionFetched,
    breakoutMetadataReceived,
    currentBreakoutRoomChanged,
    breakoutSwitchStarted,
    breakoutSwitchFinished,
    breakoutRoomLeft,
    breakoutRoomVisited,
    breakoutAnnouncementDismissed,
    resetBreakoutRooms,
} = slice.actions;

export const breakoutRoomsReducer = { breakoutRooms: slice.reducer };
