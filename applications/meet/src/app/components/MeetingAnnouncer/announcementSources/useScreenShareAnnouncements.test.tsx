import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';

import { rootReducer } from '@proton/meet/store/rootReducer';
import { mergeParticipantDecryptedNameMap } from '@proton/meet/store/slices/participants/participantsSlice';
import { setParticipantScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import { openWhiteboard } from '@proton/meet/store/slices/whiteboardSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { useScreenShareAnnouncements } from './useScreenShareAnnouncements';

const announce = vi.fn();

vi.mock('@proton/components/components/liveAnnouncer/useAnnounce', () => ({
    useAnnounce: () => announce,
}));

const renderInMeeting = () => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(mergeParticipantDecryptedNameMap({ marina: 'Marina Norbert' }));

    renderHook(() => useScreenShareAnnouncements(), {
        wrapper: ({ children }) => (
            <Provider context={ProtonStoreContext} store={store}>
                {children}
            </Provider>
        ),
    });

    return (action: Parameters<typeof store.dispatch>[0]) =>
        act(() => {
            store.dispatch(action);
        });
};

describe('useScreenShareAnnouncements', () => {
    beforeEach(() => {
        announce.mockClear();
    });

    it('announces a share that takes the stage', () => {
        const dispatch = renderInMeeting();

        dispatch(setParticipantScreenShare('marina'));

        expect(announce).toHaveBeenCalledTimes(1);
        expect(announce.mock.calls[0][0]).toContain('Marina Norbert');
    });

    it('leaves a share that starts while the whiteboard stays on stage to the presenting notice', () => {
        const dispatch = renderInMeeting();
        dispatch(openWhiteboard());

        dispatch(setParticipantScreenShare('marina'));

        expect(announce).not.toHaveBeenCalled();
    });

    it('still announces the share stopping while the whiteboard is on stage', () => {
        const dispatch = renderInMeeting();
        dispatch(openWhiteboard());
        dispatch(setParticipantScreenShare('marina'));

        dispatch(setParticipantScreenShare(null));

        expect(announce).toHaveBeenCalledTimes(1);
    });
});
