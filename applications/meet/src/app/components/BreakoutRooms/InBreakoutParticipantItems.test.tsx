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

import { InBreakoutParticipantItems, useMatchingInBreakoutParticipants } from './InBreakoutParticipantItems';

const flags = vi.hoisted(() => ({ enabled: true }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => flags.enabled }));

const ROOM_A = 'ABCDEFGHJK-0A1B2C';

const MatchingInBreakoutParticipantItems = ({ connectedIdentities }: { connectedIdentities: string[] }) => (
    <InBreakoutParticipantItems participants={useMatchingInBreakoutParticipants('', connectedIdentities)} />
);

const renderItems = ({ isHost, connectedIdentities = [] }: { isHost: boolean; connectedIdentities?: string[] }) => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setLocalParticipantIdentity('local'));
    store.dispatch(
        mergeParticipantsMap({
            local: { ParticipantUUID: 'local', EncryptedDisplayName: '', IsHost: isHost ? 1 : 0 },
            alice: { ParticipantUUID: 'alice', EncryptedDisplayName: '', InBreakout: true, BreakoutRoomName: ROOM_A },
            bob: { ParticipantUUID: 'bob', EncryptedDisplayName: '', InBreakout: false },
        })
    );
    store.dispatch(mergeParticipantDecryptedNameMap({ local: 'Lee', alice: 'Alice', bob: 'Bob' }));
    store.dispatch(
        breakoutSessionFetched({
            state: 'Open',
            rooms: [{ roomName: ROOM_A, label: 'Design' }],
            allowReturnToMain: true,
            returnBy: null,
            myRoomName: null,
            assignments: null,
        })
    );

    render(
        <Provider context={ProtonStoreContext} store={store}>
            <ul>
                <MatchingInBreakoutParticipantItems connectedIdentities={connectedIdentities} />
            </ul>
        </Provider>
    );
};

describe('InBreakoutParticipantItems', () => {
    beforeEach(() => {
        flags.enabled = true;
    });

    it('shows a host which breakout room a participant is in', () => {
        renderItems({ isHost: true });

        expect(screen.getByRole('listitem')).toHaveTextContent('Alice');
        expect(screen.getByRole('listitem')).toHaveTextContent('In a breakout room · Design');
    });

    it('shows a participant only that someone is in a breakout room', () => {
        renderItems({ isHost: false });

        expect(screen.getByRole('listitem')).toHaveTextContent('In a breakout room');
        expect(screen.getByRole('listitem')).not.toHaveTextContent('Design');
    });

    it('leaves out someone Slim-API still marks in a breakout room once they are connected to the main room', () => {
        renderItems({ isHost: true, connectedIdentities: ['local', 'alice'] });

        expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
    });

    it('shows nothing while the flag is off', () => {
        flags.enabled = false;
        renderItems({ isHost: true });

        expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
    });
});
