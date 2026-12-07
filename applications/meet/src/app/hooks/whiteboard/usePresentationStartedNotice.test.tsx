import type { ReactElement, ReactNode } from 'react';
import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';

import type { CreateNotificationOptions } from '@proton/app-context/notifications/interfaces';
import { rootReducer } from '@proton/meet/store/rootReducer';
import {
    ParticipantsLayouts,
    SpotlightSources,
    selectSpotlightSource,
    setParticipantsLayout,
} from '@proton/meet/store/slices/layoutSlice';
import {
    mergeParticipantDecryptedNameMap,
    setLocalParticipantIdentity,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { setParticipantScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import { closeWhiteboard, openWhiteboard } from '@proton/meet/store/slices/whiteboardSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { usePresentationStartedNotice } from './usePresentationStartedNotice';

const NOTICE_ID = 7;
const createNotification = vi.fn((_options: CreateNotificationOptions) => NOTICE_ID);
const hideNotification = vi.fn();

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification, hideNotification }),
}));

const renderInMeeting = (decryptedNames: Record<string, string> = { me: 'Alex', marina: 'Marina Norbert' }) => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setLocalParticipantIdentity('me'));
    store.dispatch(mergeParticipantDecryptedNameMap(decryptedNames));

    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider context={ProtonStoreContext} store={store}>
            {children}
        </Provider>
    );

    renderHook(() => usePresentationStartedNotice(), { wrapper });

    const dispatch = (...actions: Parameters<typeof store.dispatch>[0][]) =>
        act(() => {
            actions.forEach((action) => store.dispatch(action));
        });

    const renderShownNotice = () => {
        const [[options]] = createNotification.mock.calls;
        render(options.text as ReactElement, { wrapper });
    };

    return { store, dispatch, renderShownNotice };
};

describe('usePresentationStartedNotice', () => {
    beforeEach(() => {
        createNotification.mockClear();
        hideNotification.mockClear();
    });

    it('tells someone on the whiteboard who started presenting, with View and no close button', () => {
        const { dispatch, renderShownNotice } = renderInMeeting();

        dispatch(openWhiteboard(), setParticipantScreenShare('marina'));

        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'info', showCloseButton: false })
        );
        renderShownNotice();
        expect(screen.getByText('Marina Norbert is presenting')).toBeVisible();
        expect(screen.getByRole('button', { name: 'View' })).toBeVisible();
    });

    it('puts the presentation on stage on View, and closes the notice', () => {
        const { store, dispatch, renderShownNotice } = renderInMeeting();
        dispatch(openWhiteboard(), setParticipantScreenShare('marina'));
        renderShownNotice();

        fireEvent.click(screen.getByRole('button', { name: 'View' }));

        expect(selectSpotlightSource(store.getState())).toBe(SpotlightSources.ScreenShare);
        expect(hideNotification).toHaveBeenCalledWith(NOTICE_ID);
    });

    it('says a participant is presenting until the presenter name is decrypted, then names them', () => {
        const { dispatch, renderShownNotice } = renderInMeeting({ me: 'Alex' });
        dispatch(openWhiteboard(), setParticipantScreenShare('marina'));
        renderShownNotice();

        expect(screen.getByText('A participant is presenting')).toBeVisible();

        dispatch(mergeParticipantDecryptedNameMap({ marina: 'Marina Norbert' }));

        expect(screen.getByText('Marina Norbert is presenting')).toBeVisible();
    });

    it('closes the notice when the presentation ends', () => {
        const { dispatch } = renderInMeeting();
        dispatch(openWhiteboard(), setParticipantScreenShare('marina'));

        dispatch(setParticipantScreenShare(null));

        expect(hideNotification).toHaveBeenCalledWith(NOTICE_ID);
    });

    it('closes the notice when the whiteboard closes', () => {
        const { dispatch } = renderInMeeting();
        dispatch(openWhiteboard(), setParticipantScreenShare('marina'));

        dispatch(closeWhiteboard());

        expect(hideNotification).toHaveBeenCalledWith(NOTICE_ID);
    });

    it('shows nothing when the presentation starts away from the whiteboard, since it takes the stage', () => {
        const { dispatch } = renderInMeeting();

        dispatch(
            openWhiteboard(),
            setParticipantsLayout(ParticipantsLayouts.Gallery),
            setParticipantScreenShare('marina')
        );

        expect(createNotification).not.toHaveBeenCalled();
    });

    it('shows nothing for your own presentation', () => {
        const { dispatch } = renderInMeeting();

        dispatch(openWhiteboard(), setParticipantScreenShare('me'));

        expect(createNotification).not.toHaveBeenCalled();
    });

    it('shows nothing for a presentation already running when the whiteboard opens', () => {
        const { dispatch } = renderInMeeting();

        dispatch(setParticipantScreenShare('marina'), openWhiteboard());

        expect(createNotification).not.toHaveBeenCalled();
    });
});
