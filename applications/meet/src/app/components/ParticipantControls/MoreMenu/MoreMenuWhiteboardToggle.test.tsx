import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen, within } from '@testing-library/react';

import { useMeetDispatch } from '@proton/meet/store/hooks';
import { rootReducer } from '@proton/meet/store/rootReducer';
import { closeWhiteboard, openWhiteboard } from '@proton/meet/store/slices/whiteboardSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { MoreMenu } from './MoreMenu';

const flags = vi.hoisted(() => ({ enabled: new Set<string>() }));
const room = vi.hoisted(() => ({ metadata: undefined as string | undefined }));

vi.mock('@livekit/components-react', () => ({
    useRoomInfo: () => ({ name: 'room', metadata: room.metadata }),
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: (name: string) => flags.enabled.has(name),
}));

vi.mock('../../../hooks/whiteboard/useWhiteboardActions', () => ({
    useWhiteboardActions: () => {
        const dispatch = useMeetDispatch();
        return {
            openWhiteboard: async () => {
                dispatch(openWhiteboard());
            },
            closeWhiteboard: () => dispatch(closeWhiteboard()),
        };
    },
}));

vi.mock('@livekit/components-core', () => ({
    supportsScreenSharing: () => true,
}));

vi.mock('@proton/components/hooks/useActiveBreakpoint', () => ({
    default: () => ({ viewportWidth: {} }),
}));

vi.mock('../../RecordingControls/useRecordingToggle', () => ({
    useRecordingToggle: () => ({ isVisible: false }),
}));

vi.mock('../../Settings/useLiveCaptionsToggle', () => ({
    useLiveCaptionsToggle: () => ({ checked: false, onChange: vi.fn() }),
}));

vi.mock('../../../hooks/useHelpAndFeedback', () => ({
    useHelpAndFeedback: () => ({}),
}));

vi.mock('../../ParticipantsLayout/LayoutSelector/useLayoutOptions', () => ({
    useLayoutOptions: () => ({ options: [] }),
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

const renderOpenSheet = (store = configureStore({ reducer: rootReducer })) => {
    render(
        <Provider context={ProtonStoreContext} store={store}>
            <MoreMenu variant="sheet" />
        </Provider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    return store;
};

const sheet = () => screen.getByRole('dialog', { name: 'More options' });
const whiteboardToggle = () => within(sheet()).getByRole('checkbox', { name: 'Whiteboard' });

describe('More options Whiteboard toggle', () => {
    beforeEach(() => {
        flags.enabled = new Set(['MeetWhiteboard', 'MeetLiveCaptions']);
        room.metadata = undefined;
    });

    it('comes right after Live captions', () => {
        renderOpenSheet();

        const liveCaptionsToggle = within(sheet()).getByRole('checkbox', { name: 'Live captions' });
        expect(within(sheet()).getAllByRole('checkbox').slice(-2)).toEqual([liveCaptionsToggle, whiteboardToggle()]);
    });

    it('opens the whiteboard when turned on and closes it when turned off', () => {
        const store = renderOpenSheet();
        expect(whiteboardToggle()).not.toBeChecked();

        fireEvent.click(whiteboardToggle());

        expect(store.getState().whiteboard.isOpen).toBe(true);
        expect(whiteboardToggle()).toBeChecked();

        fireEvent.click(whiteboardToggle());

        expect(store.getState().whiteboard.isOpen).toBe(false);
        expect(whiteboardToggle()).not.toBeChecked();
    });

    it('is not listed while the MeetWhiteboard flag is off', () => {
        flags.enabled = new Set(['MeetLiveCaptions']);
        renderOpenSheet();

        expect(within(sheet()).queryByRole('checkbox', { name: 'Whiteboard' })).not.toBeInTheDocument();
    });

    it('still closes a whiteboard left open after the MeetWhiteboard flag turned off', () => {
        flags.enabled = new Set();
        const store = configureStore({ reducer: rootReducer });
        store.dispatch(openWhiteboard());
        renderOpenSheet(store);

        fireEvent.click(whiteboardToggle());

        expect(store.getState().whiteboard.isOpen).toBe(false);
    });

    it('is no longer an action row', () => {
        renderOpenSheet();

        expect(within(sheet()).queryByRole('button', { name: /whiteboard/i })).not.toBeInTheDocument();
    });

    it('stays listed but turned off, with the reason, while the host turned the whiteboard off', () => {
        room.metadata = JSON.stringify({ whiteboard_disabled: true });
        const store = renderOpenSheet();

        expect(whiteboardToggle()).toBeDisabled();
        expect(whiteboardToggle()).not.toBeChecked();
        expect(whiteboardToggle()).toHaveAccessibleDescription('The host turned off the whiteboard for this meeting');

        fireEvent.click(whiteboardToggle());

        expect(store.getState().whiteboard.isOpen).toBe(false);
    });

    it('opens the whiteboard while only live captions are turned off by the host', () => {
        room.metadata = JSON.stringify({ captions_disabled: true });
        const store = renderOpenSheet();

        expect(whiteboardToggle()).toBeEnabled();
        fireEvent.click(whiteboardToggle());

        expect(store.getState().whiteboard.isOpen).toBe(true);
    });
});
