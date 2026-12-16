import { useState } from 'react';

import { c } from 'ttag';

import { useAnnounce } from '@proton/components/components/liveAnnouncer/useAnnounce';
import useLoading from '@proton/hooks/useLoading';
import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import {
    type BreakoutDraft,
    type OpenBreakoutSessionResult,
    breakoutDraftChanged,
    fetchBreakoutSessionThunk,
    openBreakoutSessionThunk,
    selectBreakoutDraft,
} from '@proton/meet/store/slices/breakoutRoomsSlice';
import { selectMeetingLinkName } from '@proton/meet/store/slices/currentMeeting';
import { MAX_BREAKOUT_ROOMS, reportBreakoutError } from '@proton/meet/utils/breakoutRooms';

import { useMeetContext } from '../../contexts/MeetContext';
import { getDefaultBreakoutRoomLabel } from './getBreakoutRoomLabel';
import { useAssignableParticipants } from './useAssignableParticipants';

const DEFAULT_ROOM_COUNT = 2;

const getDefaultDraft = (): BreakoutDraft => ({
    roomCountInput: String(DEFAULT_ROOM_COUNT),
    labels: Array.from({ length: DEFAULT_ROOM_COUNT }, (_, index) => getDefaultBreakoutRoomLabel(index)),
    mode: 'automatic',
    manualRoomIndexes: {},
    timerInput: '',
    allowReturnToMain: true,
});

const parseRoomCount = (input: string) => {
    const count = Number(input);
    return Number.isInteger(count) && count >= 1 && count <= MAX_BREAKOUT_ROOMS ? count : null;
};

const parseDurationSeconds = (input: string) => {
    if (input.trim() === '') {
        return null;
    }
    const minutes = Number(input);
    return Number.isInteger(minutes) && minutes >= 1 ? minutes * 60 : undefined;
};

type OpenResult = OpenBreakoutSessionResult | 'failed';

const getOpenErrorMessage = (result: Exclude<OpenResult, 'opened'>) => {
    if (result === 'alreadyOpen') {
        return c('Error').t`Breakout rooms are already open`;
    }
    if (result === 'rateLimited') {
        return c('Error').t`Too many attempts. Wait a moment and try again.`;
    }
    return c('Error').t`Breakout rooms could not be opened. Try again.`;
};

export const useBreakoutRoomsDraft = () => {
    const dispatch = useMeetDispatch();
    const announce = useAnnounce();
    const meetingLinkName = useMeetSelector(selectMeetingLinkName);
    const { getDecryptionKey } = useMeetContext();
    const { reportMeetError } = useMeetErrorReporting();
    const participants = useAssignableParticipants();

    const draft = useMeetSelector(selectBreakoutDraft) ?? getDefaultDraft();
    const { roomCountInput, labels, mode, manualRoomIndexes, timerInput, allowReturnToMain } = draft;
    const [error, setError] = useState<string | null>(null);
    const [isOpening, withOpening] = useLoading();

    const roomCount = parseRoomCount(roomCountInput);
    const durationSeconds = parseDurationSeconds(timerInput);
    const roomLabels = labels.map((label, index) => label.trim() || getDefaultBreakoutRoomLabel(index));

    const updateDraft = (changes: Partial<BreakoutDraft>) => dispatch(breakoutDraftChanged({ ...draft, ...changes }));

    const changeRoomCount = (input: string) => {
        const count = parseRoomCount(input);
        updateDraft({
            roomCountInput: input,
            labels:
                count === null
                    ? labels
                    : Array.from({ length: count }, (_, index) => labels[index] ?? getDefaultBreakoutRoomLabel(index)),
        });
    };

    const getAssignments = () =>
        mode === 'automatic'
            ? participants.map(({ participantUuid }, index) => ({ participantUuid, roomIndex: index % labels.length }))
            : participants.flatMap(({ participantUuid }) => {
                  const roomIndex = manualRoomIndexes[participantUuid];
                  return roomIndex === null || roomIndex === undefined || roomIndex >= labels.length
                      ? []
                      : [{ participantUuid, roomIndex }];
              });

    const openSession = async (durationSeconds: number | null): Promise<OpenResult> => {
        const decryptionKey = getDecryptionKey();
        if (!decryptionKey) {
            return 'failed';
        }
        const result = await dispatch(
            openBreakoutSessionThunk({
                meetingLinkName,
                decryptionKey,
                reportMeetError,
                roomLabels,
                assignments: getAssignments(),
                durationSeconds,
                allowReturnToMain,
            })
        );
        if (result === 'alreadyOpen') {
            await dispatch(fetchBreakoutSessionThunk({ meetingLinkName, decryptionKey, reportMeetError })).catch(
                reportBreakoutError(reportMeetError, 'Breakout session could not be fetched after opening')
            );
        }
        return result;
    };

    const open = async () => {
        if (durationSeconds === undefined) {
            return;
        }
        setError(null);
        await withOpening(async () => {
            const result = await openSession(durationSeconds).catch((error: unknown): OpenResult => {
                reportBreakoutError(reportMeetError, 'Breakout rooms could not be opened')(error);
                return 'failed';
            });
            if (result === 'opened') {
                announce(c('Info').t`Breakout rooms opened`, { politeness: 'polite' });
            } else {
                setError(getOpenErrorMessage(result));
            }
        });
    };

    return {
        ...draft,
        roomCount,
        durationSeconds,
        roomLabels,
        participants,
        error,
        isOpening,
        updateDraft,
        changeRoomCount,
        open,
    };
};
