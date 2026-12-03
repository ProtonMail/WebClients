import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { currentMeetingReducer } from '@proton/meet/store/slices/currentMeeting';
import { meetingInfoModelReducer } from '@proton/meet/store/slices/meetingInfoModel';
import {
    initialState as initialParticipantsState,
    participantsReducer,
} from '@proton/meet/store/slices/participants/participantsSlice';
import type { MeetChatMessage } from '@proton/meet/types/types';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { MeetingUpdateSnackbar } from './MeetingUpdateSnackbar';
import { MentionSnackbar } from './MentionSnackbar';

const senderName = 'John Doe';

const createMessage = (message: string): MeetChatMessage => ({
    type: 'message',
    id: 'message-id',
    identity: 'sender',
    timestamp: 1718534400,
    message,
    attachment: { url: 'https://drive.proton.me/urls/ABC123#Gen3ratedPw', expires: 1_800_000_000 },
});

const createStore = () =>
    configureStore({
        reducer: { ...participantsReducer, ...currentMeetingReducer, ...meetingInfoModelReducer },
        preloadedState: {
            participants: {
                ...initialParticipantsState,
                participantDecryptedNameMap: { sender: senderName },
            },
        },
    });

const renderInStore = (children: React.ReactNode) =>
    render(
        <Provider context={ProtonStoreContext} store={createStore()}>
            {children}
        </Provider>
    );

const getBodyWithText = (text: string) =>
    screen.getByText((_, element) => element?.tagName === 'DIV' && element.textContent === text);

describe.each([
    {
        name: 'MeetingUpdateSnackbar',
        renderSnackbar: (message: MeetChatMessage) =>
            renderInStore(<MeetingUpdateSnackbar update={message} onClose={vi.fn()} />),
    },
    {
        name: 'MentionSnackbar',
        renderSnackbar: (message: MeetChatMessage) =>
            renderInStore(<MentionSnackbar message={message} onClose={vi.fn()} />),
    },
])('$name', ({ renderSnackbar }) => {
    afterEach(cleanup);

    it('shows "Sent a file" for a file sent without a caption', () => {
        renderSnackbar(createMessage(''));

        expect(getBodyWithText('Sent a file')).toBeInTheDocument();
    });

    it('shows the caption followed by "Sent a file" for a file sent with a caption', () => {
        renderSnackbar(createMessage('look at this'));

        expect(getBodyWithText('look at this Sent a file')).toBeInTheDocument();
    });
});
