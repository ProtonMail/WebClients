import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';

import { rootReducer } from '@proton/meet/store/rootReducer';
import {
    mergeParticipantDecryptedNameMap,
    setLocalParticipantIdentity,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { setParticipantScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { useScreenShareLabel } from './useScreenShareLabel';

const renderLabel = (presenter: string) => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setLocalParticipantIdentity('me'));
    store.dispatch(mergeParticipantDecryptedNameMap({ me: 'Alex' }));
    store.dispatch(setParticipantScreenShare(presenter));

    const { result } = renderHook(() => useScreenShareLabel(), {
        wrapper: ({ children }) => (
            <Provider context={ProtonStoreContext} store={store}>
                {children}
            </Provider>
        ),
    });

    return { result, store };
};

describe('useScreenShareLabel', () => {
    it('names a remote presenter', () => {
        const { result, store } = renderLabel('marina');
        act(() => {
            store.dispatch(mergeParticipantDecryptedNameMap({ marina: 'Marina Norbert' }));
        });

        expect(result.current).toBe('Marina Norbert is presenting');
    });

    it('says a participant is presenting until the presenter name is decrypted', () => {
        const { result } = renderLabel('marina');

        expect(result.current).toBe('A participant is presenting');
    });

    it('marks your own presentation', () => {
        const { result } = renderLabel('me');

        expect(result.current).toBe('Alex (you) is presenting');
    });
});
