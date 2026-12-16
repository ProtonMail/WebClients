import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { render, screen } from '@testing-library/react';

import { rootReducer } from '@proton/meet/store/rootReducer';
import { breakoutSessionFetched } from '@proton/meet/store/slices/breakoutRoomsSlice';
import {
    mergeParticipantDecryptedNameMap,
    mergeParticipantsMap,
    setLocalParticipantIdentity,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { AllParticipantsTab } from './AllParticipantsTab';

vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => true }));
vi.mock('../../../contexts/MediaManagementProvider/MediaManagementContext', () => ({
    useMediaManagementContext: () => ({ toggleVideo: vi.fn(), isVideoEnabled: true }),
}));
vi.mock('../../../hooks/useCopyTextToClipboard.ts', () => ({ useCopyTextToClipboard: () => vi.fn() }));

const ROOM_A = 'ABCDEFGHJK-0A1B2C';

const renderSearch = (searchExpression: string) => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setLocalParticipantIdentity('local'));
    store.dispatch(
        mergeParticipantsMap({
            local: { ParticipantUUID: 'local', EncryptedDisplayName: '', IsHost: 1 },
            alice: { ParticipantUUID: 'alice', EncryptedDisplayName: '', InBreakout: true, BreakoutRoomName: ROOM_A },
        })
    );
    store.dispatch(mergeParticipantDecryptedNameMap({ local: 'Lee', alice: 'Alice' }));
    store.dispatch(
        breakoutSessionFetched({
            state: 'Open',
            rooms: [{ roomName: ROOM_A, label: 'Design' }],
            allowReturnToMain: true,
            returnBy: null,
            myRoomName: null,
            assignments: {},
        })
    );

    render(
        <Provider context={ProtonStoreContext} store={store}>
            <AllParticipantsTab participants={[]} setIsScrolled={vi.fn()} searchExpression={searchExpression} />
        </Provider>
    );
};

describe('AllParticipantsTab search', () => {
    it('lists a participant in a breakout room who matches when nobody in the room does', () => {
        renderSearch('Alice');

        expect(screen.getByRole('listitem')).toHaveTextContent('Alice');
        expect(screen.queryByText('No results found')).not.toBeInTheDocument();
    });

    it('says no results when nobody matches, in the room or in a breakout room', () => {
        renderSearch('Zoe');

        expect(screen.getByText('No results found')).toBeInTheDocument();
    });
});
