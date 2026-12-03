import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, screen, within } from '@testing-library/react';

import { SpotlightSources, layoutReducer, setSpotlightSource } from '@proton/meet/store/slices/layoutSlice';
import { screenShareStatusReducer } from '@proton/meet/store/slices/screenShareStatusSlice';
import {
    openWhiteboard,
    setIsRemoteWhiteboardOpen,
    whiteboardReducer,
} from '@proton/meet/store/slices/whiteboardSlice';
import type { WhiteboardSync } from '@proton/meet/whiteboard/types';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { endWhiteboardSession, setWhiteboardSession } from '../../../hooks/whiteboard/whiteboardSession';
import { MoreMenuSheet } from './MoreMenuSheet';

const mocks = vi.hoisted(() => ({
    openWhiteboard: vi.fn(),
    closeWhiteboard: vi.fn(),
    showWhiteboard: vi.fn(),
}));

const flags = vi.hoisted(() => ({ isWhiteboardEnabled: true }));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: (name: string) => name === 'MeetWhiteboard' && flags.isWhiteboardEnabled,
}));

vi.mock('@livekit/components-core', () => ({
    supportsScreenSharing: () => true,
}));

vi.mock('../../../hooks/whiteboard/useWhiteboardActions', () => ({
    useWhiteboardActions: () => mocks,
}));

vi.mock('../../../contexts/MeetContext', () => ({
    useMeetContext: () => ({ startScreenShare: vi.fn(), stopScreenShare: vi.fn() }),
}));

vi.mock('../../../hooks/bridges/useRaiseHand', () => ({
    useRaiseHand: () => ({ isHandRaised: false, toggleHand: vi.fn() }),
}));

vi.mock('../../../hooks/bridges/useEmojiReaction', () => ({
    useEmojiReaction: () => vi.fn(),
    useAvailableEmojiReactions: () => [],
}));

const createStore = () =>
    configureStore({ reducer: { ...whiteboardReducer, ...layoutReducer, ...screenShareStatusReducer } });

const renderSheet = (store = createStore()) => {
    render(
        <Provider context={ProtonStoreContext} store={store}>
            <MoreMenuSheet onClose={vi.fn()} toggles={[]} actions={[]} />
        </Provider>
    );
};

const sheetButtonNames = () =>
    within(screen.getByRole('dialog', { name: 'More options' }))
        .getAllByRole('button')
        .map((button) => button.textContent);

describe('More options whiteboard entry', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        flags.isWhiteboardEnabled = true;
    });

    afterEach(() => {
        act(() => endWhiteboardSession());
    });

    it('is listed right after Share screen', () => {
        renderSheet();

        const names = sheetButtonNames();
        expect(names[names.indexOf('Share screen') + 1]).toBe('Start whiteboard');
    });

    it('is not listed while the MeetWhiteboard flag is off', () => {
        flags.isWhiteboardEnabled = false;
        renderSheet();

        expect(sheetButtonNames()).not.toContain('Start whiteboard');
    });

    it('still closes a board left open after the MeetWhiteboard flag turned off', () => {
        flags.isWhiteboardEnabled = false;
        const store = createStore();
        store.dispatch(openWhiteboard());
        renderSheet(store);

        fireEvent.click(screen.getByRole('button', { name: 'Close whiteboard' }));

        expect(mocks.closeWhiteboard).toHaveBeenCalledTimes(1);
    });

    it('opens the board the participant closed while nobody else has it open', () => {
        setWhiteboardSession({ sync: {} as WhiteboardSync, WhiteboardEditor: () => <div />, dispose: vi.fn() });
        renderSheet();

        fireEvent.click(screen.getByRole('button', { name: 'Open whiteboard' }));

        expect(mocks.openWhiteboard).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['starts the board when nobody has it open', [], 'Start whiteboard', mocks.openWhiteboard],
        [
            'opens the board another participant started',
            [setIsRemoteWhiteboardOpen(true)],
            'Open whiteboard',
            mocks.openWhiteboard,
        ],
        [
            'shows the open board again once something else takes the spotlight',
            [openWhiteboard(), setSpotlightSource(SpotlightSources.ActiveSpeaker)],
            'Show whiteboard',
            mocks.showWhiteboard,
        ],
    ])('%s', (_, setupActions, buttonName, action) => {
        const store = createStore();
        setupActions.forEach((setupAction) => store.dispatch(setupAction));
        renderSheet(store);

        fireEvent.click(screen.getByRole('button', { name: buttonName }));

        expect(action).toHaveBeenCalledTimes(1);
    });
});
