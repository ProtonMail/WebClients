import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { rootReducer } from '@proton/meet/store/rootReducer';
import {
    mergeParticipantDecryptedNameMap,
    setLocalParticipantIdentity,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { setParticipantScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import { closeWhiteboard, openWhiteboard } from '@proton/meet/store/slices/whiteboardSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { ParticipantsLayout } from './ParticipantsLayout';

vi.mock('@proton/components/hooks/useActiveBreakpoint', () => ({
    default: () => ({ viewportWidth: { '>=large': true } }),
}));

vi.mock('../Whiteboard/WhiteboardLayout', () => ({
    WhiteboardLayout: () => <section aria-label="Whiteboard stage" />,
}));

vi.mock('./Layouts/ShareScreenLayout', () => ({
    ShareScreenLayout: () => <section aria-label="Presentation stage" />,
}));

vi.mock('./Layouts/ParticipantGalleryLayout', () => ({
    ParticipantGalleryLayout: () => <section aria-label="Gallery" />,
}));

vi.mock('./Layouts/SpeakerLayout', () => ({
    SpeakerLayout: () => <section aria-label="Speaker stage" />,
}));

vi.mock('../../hooks/screenShare/useScreenShareVideo', () => ({
    useScreenShareVideo: () => ({ current: null }),
}));

vi.mock('../../contexts/ParticipantsProvider/SortedParticipantsProvider', () => ({
    useSidebarPagedParticipants: () => [{ identity: 'bob' }],
}));

vi.mock('./Layouts/shared/ParticipantTile/ParticipantTile', () => ({
    ParticipantTile: ({ participant }: { participant: { identity: string } }) => (
        <div aria-label={participant.identity} className="participant-tile-body" role="group" />
    ),
}));

const renderMeeting = () => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setLocalParticipantIdentity('me'));
    store.dispatch(mergeParticipantDecryptedNameMap({ me: 'Alex', marina: 'Marina Norbert' }));

    render(
        <Provider context={ProtonStoreContext} store={store}>
            <ParticipantsLayout />
        </Provider>
    );

    return (...actions: Parameters<typeof store.dispatch>[0][]) =>
        act(() => {
            actions.forEach((action) => store.dispatch(action));
        });
};

describe('ParticipantsLayout while the whiteboard and a presentation are both live', () => {
    it('keeps the whiteboard on stage and offers the presentation first in the strip', () => {
        const dispatch = renderMeeting();

        dispatch(openWhiteboard(), setParticipantScreenShare('marina'));

        expect(screen.getByRole('region', { name: 'Whiteboard stage' })).toBeVisible();
        const tile = screen.getByRole('button', { name: 'View Marina Norbert’s presentation' });
        expect(tile).toHaveTextContent('Marina Norbert is presenting');
        expect(
            tile.compareDocumentPosition(screen.getByRole('group', { name: 'bob' })) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
    });

    it('swaps the stage and the tile on each click, and the tile keeps the focus', () => {
        const dispatch = renderMeeting();
        dispatch(openWhiteboard(), setParticipantScreenShare('marina'));
        const tile = screen.getByRole('button', { name: 'View Marina Norbert’s presentation' });
        tile.focus();

        fireEvent.click(tile);

        expect(screen.getByRole('region', { name: 'Presentation stage' })).toBeVisible();
        expect(screen.getByRole('button', { name: 'View whiteboard' })).toHaveFocus();
        // Its visible words, read together, are part of its name (WCAG 2.5.3).
        expect(screen.getByRole('button', { name: 'View whiteboard' }).textContent).toBe('View Whiteboard');

        fireEvent.click(screen.getByRole('button', { name: 'View whiteboard' }));

        expect(screen.getByRole('region', { name: 'Whiteboard stage' })).toBeVisible();
        expect(screen.getByRole('button', { name: 'View Marina Norbert’s presentation' })).toHaveFocus();
    });

    it('names your own presentation as yours', () => {
        const dispatch = renderMeeting();

        dispatch(openWhiteboard(), setParticipantScreenShare('me'));

        expect(screen.getByRole('button', { name: 'View your presentation' })).toHaveTextContent(
            'Alex (you) is presenting'
        );
    });

    it('names the tile without the presenter until their name is decrypted', () => {
        const dispatch = renderMeeting();

        dispatch(openWhiteboard(), setParticipantScreenShare('carol'));
        expect(screen.getByRole('button', { name: 'View the presentation' })).toBeVisible();

        dispatch(mergeParticipantDecryptedNameMap({ carol: 'Carol' }));
        expect(screen.getByRole('button', { name: 'View Carol’s presentation' })).toBeVisible();
    });

    it('removes the tile and brings the whiteboard back when the viewed presentation ends', () => {
        const dispatch = renderMeeting();
        dispatch(openWhiteboard(), setParticipantScreenShare('marina'));
        fireEvent.click(screen.getByRole('button', { name: 'View Marina Norbert’s presentation' }));

        dispatch(setParticipantScreenShare(null));

        expect(screen.getByRole('region', { name: 'Whiteboard stage' })).toBeVisible();
        expect(screen.queryByRole('button', { name: /^View/ })).not.toBeInTheDocument();
    });

    it('removes the tile and keeps the viewed presentation on stage when the whiteboard closes', () => {
        const dispatch = renderMeeting();
        dispatch(openWhiteboard(), setParticipantScreenShare('marina'));
        fireEvent.click(screen.getByRole('button', { name: 'View Marina Norbert’s presentation' }));

        dispatch(closeWhiteboard());

        expect(screen.getByRole('region', { name: 'Presentation stage' })).toBeVisible();
        expect(screen.queryByRole('button', { name: /^View/ })).not.toBeInTheDocument();
    });
});
