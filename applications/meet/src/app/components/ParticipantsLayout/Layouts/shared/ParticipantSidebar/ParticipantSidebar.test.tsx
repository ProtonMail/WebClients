import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen } from '@testing-library/react';

import { rootReducer } from '@proton/meet/store/rootReducer';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { ParticipantSidebar } from './ParticipantSidebar';

vi.mock('../../../../../contexts/ParticipantsProvider/SortedParticipantsProvider', () => ({
    useSidebarPagedParticipants: () => [{ identity: 'bob' }],
}));

vi.mock('../ParticipantTile/ParticipantTile', () => ({
    ParticipantTile: () => null,
}));

describe('ParticipantSidebar toggle', () => {
    it('hides and shows the participants, named after what it does next', () => {
        render(
            <Provider context={ProtonStoreContext} store={configureStore({ reducer: rootReducer })}>
                <ParticipantSidebar />
            </Provider>
        );

        fireEvent.click(screen.getByRole('button', { name: 'Hide participants' }));

        expect(screen.queryByRole('button', { name: 'Hide participants' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Show participants' }));

        expect(screen.getByRole('button', { name: 'Hide participants' })).toBeVisible();
    });
});
