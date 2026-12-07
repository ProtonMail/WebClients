import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, screen, within } from '@testing-library/react';

import { participantsReducer, setIsGuestAdmin } from '@proton/meet/store/slices/participants/participantsSlice';
import { MeetingSideBars, uiStateReducer } from '@proton/meet/store/slices/uiStateSlice';
import type { WhiteboardSync } from '@proton/meet/whiteboard/types';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import type { WhiteboardSession } from '../../hooks/whiteboard/whiteboardSession';
import { endWhiteboardSession, setWhiteboardSession } from '../../hooks/whiteboard/whiteboardSession';
import { WhiteboardLayout } from './WhiteboardLayout';

// ModalTwo renders <dialog> without `open` and shows it through the app's CSS, which happy-dom does not load,
// so happy-dom's default `display: none` for a <dialog> without `open` would hide it from role queries.
beforeAll(() => {
    const style = document.createElement('style');
    style.textContent = 'dialog { display: block; }';
    document.head.appendChild(style);
});

const clearBoard = vi.fn();

const FakeEditor: WhiteboardSession['WhiteboardEditor'] = ({ onRequestClear, onOpenHelp, isHelpOpen }) => (
    <>
        <button type="button" onClick={() => onRequestClear(clearBoard)}>
            Clear whiteboard
        </button>
        <button type="button" onClick={onOpenHelp} aria-expanded={isHelpOpen}>
            Help
        </button>
    </>
);

const renderLayout = () => {
    const store = configureStore({ reducer: { ...uiStateReducer, ...participantsReducer } });
    store.dispatch(setIsGuestAdmin(true));
    act(() => setWhiteboardSession({ sync: {} as WhiteboardSync, WhiteboardEditor: FakeEditor, dispose: () => {} }));
    render(
        <Provider context={ProtonStoreContext} store={store}>
            <WhiteboardLayout />
        </Provider>
    );
    return store;
};

describe('WhiteboardLayout', () => {
    afterEach(() => {
        act(() => endWhiteboardSession());
        clearBoard.mockClear();
    });

    it('asks before clearing the whiteboard for everyone', () => {
        renderLayout();

        fireEvent.click(screen.getByRole('button', { name: 'Clear whiteboard' }));

        const dialog = screen.getByRole('dialog', { name: 'Clear whiteboard?' });
        expect(dialog).toHaveAccessibleDescription(
            'Everything on the whiteboard will be deleted for everyone in the meeting.'
        );
        expect(
            within(dialog)
                .getAllByRole('button')
                .map((button) => button.textContent)
        ).toEqual(['Clear whiteboard', 'Cancel']);
        expect(clearBoard).not.toHaveBeenCalled();
    });

    it('keeps the content on Cancel', () => {
        renderLayout();

        fireEvent.click(screen.getByRole('button', { name: 'Clear whiteboard' }));
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));

        expect(screen.queryByRole('dialog')).toBeNull();
        expect(clearBoard).not.toHaveBeenCalled();
    });

    it('clears once on confirm', () => {
        renderLayout();

        fireEvent.click(screen.getByRole('button', { name: 'Clear whiteboard' }));
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear whiteboard' }));

        expect(clearBoard).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('toggles the keyboard shortcuts panel from Help, and tells the editor whether it is open', () => {
        const store = renderLayout();
        const help = screen.getByRole('button', { name: 'Help' });
        expect(help).toHaveAttribute('aria-expanded', 'false');

        fireEvent.click(help);
        expect(store.getState().uiState.sideBarState[MeetingSideBars.WhiteboardShortcuts]).toBe(true);
        expect(help).toHaveAttribute('aria-expanded', 'true');

        fireEvent.click(help);
        expect(store.getState().uiState.sideBarState[MeetingSideBars.WhiteboardShortcuts]).toBe(false);
        expect(help).toHaveAttribute('aria-expanded', 'false');
    });
});
