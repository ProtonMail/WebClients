import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, cleanup, render } from '@testing-library/react';
import { Participant } from 'livekit-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { chatAndReactionsReducer } from '@proton/meet/store/slices/chatAndReactionsSlice';
import { participantsReducer } from '@proton/meet/store/slices/participants/participantsSlice';
import { recordingStatusReducer } from '@proton/meet/store/slices/recordingStatusSlice';
import { screenShareStatusReducer } from '@proton/meet/store/slices/screenShareStatusSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { AllParticipantsItem } from './AllParticipantsItem';

const renderItem = (participant: Participant) => {
    const store = configureStore({
        reducer: {
            ...participantsReducer,
            ...chatAndReactionsReducer,
            ...recordingStatusReducer,
            ...screenShareStatusReducer,
        },
    });

    return render(
        <Provider context={ProtonStoreContext} store={store}>
            <AllParticipantsItem
                participant={participant}
                isMuted={false}
                hasVideoPublication={false}
                isVideoDisabled={false}
                toggleVideo={vi.fn()}
            />
        </Provider>
    );
};

// The indicator is aria-hidden, so there is no role or name to query: the bars and the idle dots differ only in markup.
const getSpeakingIndicatorIcon = (container: HTMLElement) => container.querySelector('.speaking-indicator-body > svg');

describe('AllParticipantsItem speaking indicator', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    it('keeps showing the speaking bars while the participant keeps talking', () => {
        const participant = new Participant('PA_speaker', 'speaker');
        const { container } = renderItem(participant);

        expect(getSpeakingIndicatorIcon(container)).not.toHaveClass('sound-wave');

        act(() => {
            participant.setIsSpeaking(true);
        });
        act(() => {
            vi.advanceTimersByTime(5000);
        });

        expect(getSpeakingIndicatorIcon(container)).toHaveClass('sound-wave');
    });

    it('goes back to idle one second after the participant stops talking', () => {
        const participant = new Participant('PA_speaker', 'speaker');
        const { container } = renderItem(participant);

        act(() => {
            participant.setIsSpeaking(true);
        });
        act(() => {
            participant.setIsSpeaking(false);
        });
        act(() => {
            vi.advanceTimersByTime(999);
        });

        expect(getSpeakingIndicatorIcon(container)).toHaveClass('sound-wave');

        act(() => {
            vi.advanceTimersByTime(1);
        });

        expect(getSpeakingIndicatorIcon(container)).not.toHaveClass('sound-wave');
    });
});
