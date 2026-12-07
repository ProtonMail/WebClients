import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';

import { rootReducer } from '@proton/meet/store/rootReducer';
import { setLocalParticipantIdentity } from '@proton/meet/store/slices/participants/participantsSlice';
import {
    selectSidebarPagedIdentities,
    setSortedParticipantIdentities,
} from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { setParticipantScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import { openWhiteboard } from '@proton/meet/store/slices/whiteboardSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { usePaginationSizeUpdates } from './usePaginationSizeUpdates';

const REMOTE_IDENTITIES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

const renderWithBoardOpen = () => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setLocalParticipantIdentity('me'));
    store.dispatch(setSortedParticipantIdentities(['me', ...REMOTE_IDENTITIES]));
    store.dispatch(openWhiteboard());

    renderHook(() => usePaginationSizeUpdates(), {
        wrapper: ({ children }) => (
            <Provider context={ProtonStoreContext} store={store}>
                {children}
            </Provider>
        ),
    });

    return store;
};

describe('usePaginationSizeUpdates', () => {
    it('fills the six strip slots with participants when the whiteboard is on stage alone', () => {
        const store = renderWithBoardOpen();

        expect(selectSidebarPagedIdentities(store.getState())).toHaveLength(6);
    });

    it('gives the switch tile one of the six strip slots while someone presents', () => {
        const store = renderWithBoardOpen();

        act(() => {
            store.dispatch(setParticipantScreenShare('a'));
        });

        expect(selectSidebarPagedIdentities(store.getState())).toHaveLength(5);
    });
});
