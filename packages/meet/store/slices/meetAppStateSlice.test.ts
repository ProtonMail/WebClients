import type { ThunkDispatch, UnknownAction } from '@reduxjs/toolkit';
import { configureStore } from '@reduxjs/toolkit';
import { describe, expect, it } from 'vitest';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';

import { resetMeetingState } from '../resetMeetingState';
import type { MeetState } from '../rootReducer';
import { setNavigationSeed } from './currentMeeting';
import { meetReducers } from './index';
import {
    savePreviousMeeting,
    selectIsHostEndingAtTimeLimit,
    selectPreviousMeetingLink,
    selectPreviousMeetingName,
    setIsHostEndingAtTimeLimit,
} from './meetAppStateSlice';

const createStore = () => {
    const store = configureStore({ reducer: meetReducers });
    return store as unknown as Omit<typeof store, 'dispatch' | 'getState'> & {
        dispatch: ThunkDispatch<MeetState, ProtonThunkArguments, UnknownAction>;
        getState: () => MeetState;
    };
};

describe('savePreviousMeeting', () => {
    it('should save the link and the name of the current meeting', () => {
        const store = createStore();
        store.dispatch(
            setNavigationSeed({ meetingName: 'Design Weekly', isPersonalRoom: false, canManageWaitingRoom: false })
        );

        store.dispatch(savePreviousMeeting('link'));

        expect(selectPreviousMeetingLink(store.getState())).toBe('link');
        expect(selectPreviousMeetingName(store.getState())).toBe('Design Weekly');
    });

    it('should save an empty name when the current meeting has no name', () => {
        const store = createStore();

        store.dispatch(savePreviousMeeting('link'));

        expect(selectPreviousMeetingLink(store.getState())).toBe('link');
        expect(selectPreviousMeetingName(store.getState())).toBe('');
    });
});

describe('isHostEndingAtTimeLimit', () => {
    it('survives the meeting state teardown', () => {
        const store = createStore();
        store.dispatch(setIsHostEndingAtTimeLimit(true));

        store.dispatch(resetMeetingState());

        expect(selectIsHostEndingAtTimeLimit(store.getState())).toBe(true);
    });
});
