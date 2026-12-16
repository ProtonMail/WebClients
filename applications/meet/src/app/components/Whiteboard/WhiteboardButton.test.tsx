import type { ReactNode } from 'react';
import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { useMeetDispatch } from '@proton/meet/store/hooks';
import { rootReducer } from '@proton/meet/store/rootReducer';
import { mergeParticipantDecryptedNameMap } from '@proton/meet/store/slices/participants/participantsSlice';
import {
    closeWhiteboard,
    openWhiteboard,
    remoteWhiteboardHoldersChanged,
} from '@proton/meet/store/slices/whiteboardSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { SideBar } from '../../atoms/SideBar/SideBar';
import { WhiteboardButton } from './WhiteboardButton';

const flags = vi.hoisted(() => ({ isWhiteboardEnabled: true }));
const room = vi.hoisted(() => ({ metadata: undefined as string | undefined }));

vi.mock('@livekit/components-react', () => ({
    useRoomInfo: () => ({ name: 'room', metadata: room.metadata }),
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: (name: string) => name === 'MeetWhiteboard' && flags.isWhiteboardEnabled,
}));

vi.mock('../../hooks/whiteboard/useWhiteboardActions', () => ({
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

const renderButton = (meetingContent?: ReactNode) => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(mergeParticipantDecryptedNameMap({ marina: 'Marina Norbert' }));
    store.dispatch(remoteWhiteboardHoldersChanged({ holderIdentities: [], isInitial: true }));
    render(
        <Provider context={ProtonStoreContext} store={store}>
            {meetingContent}
            <WhiteboardButton />
        </Provider>
    );
    return store;
};

const startedByMarina = () => remoteWhiteboardHoldersChanged({ holderIdentities: ['marina'], isInitial: false });

const popup = () => screen.queryByRole('dialog', { name: 'Marina Norbert started the whiteboard' });
const openButton = () => screen.getByRole('button', { name: 'Open whiteboard' });

describe('WhiteboardButton', () => {
    beforeEach(() => {
        flags.isWhiteboardEnabled = true;
        room.metadata = undefined;
    });

    it('is not in the control bar before anyone starts the whiteboard', () => {
        renderButton();

        expect(screen.queryByRole('button', { name: /whiteboard/i })).not.toBeInTheDocument();
    });

    it('opens the whiteboard someone else started', () => {
        const store = renderButton();
        act(() => {
            store.dispatch(startedByMarina());
        });

        fireEvent.click(openButton());

        expect(store.getState().whiteboard.isOpen).toBe(true);
        expect(screen.getByRole('button', { name: 'Close whiteboard' })).toBeInTheDocument();
    });

    it('stays in the control bar once the whiteboard is closed', () => {
        const store = renderButton();
        act(() => {
            store.dispatch(openWhiteboard());
        });

        fireEvent.click(screen.getByRole('button', { name: 'Close whiteboard' }));

        expect(store.getState().whiteboard.isOpen).toBe(false);
        expect(openButton()).toBeInTheDocument();
    });

    it('stays in the control bar once everyone else closed the whiteboard', () => {
        const store = renderButton();
        act(() => {
            store.dispatch(startedByMarina());
        });

        act(() => {
            store.dispatch(remoteWhiteboardHoldersChanged({ holderIdentities: [], isInitial: false }));
        });

        expect(openButton()).toBeInTheDocument();
    });

    it('is not in the control bar while the MeetWhiteboard flag is off', () => {
        flags.isWhiteboardEnabled = false;
        const store = renderButton();
        act(() => {
            store.dispatch(startedByMarina());
        });

        expect(screen.queryByRole('button', { name: /whiteboard/i })).not.toBeInTheDocument();
    });

    it('is not in the control bar while the host turned the whiteboard off', () => {
        room.metadata = JSON.stringify({ whiteboard_disabled: true });
        const store = renderButton();
        act(() => {
            store.dispatch(startedByMarina());
        });

        expect(screen.queryByRole('button', { name: /whiteboard/i })).not.toBeInTheDocument();
        expect(popup()).not.toBeInTheDocument();
    });
});

describe('the "started the whiteboard" popup', () => {
    beforeEach(() => {
        flags.isWhiteboardEnabled = true;
        room.metadata = undefined;
    });

    it('tells who started the whiteboard, highlights its button and keeps focus where it was', () => {
        const store = renderButton();
        const focusedBefore = document.activeElement;

        act(() => {
            store.dispatch(startedByMarina());
        });

        expect(popup()).toBeInTheDocument();
        expect(openButton()).toHaveClass('circle-button-highlight');
        expect(document.activeElement).toBe(focusedBefore);
    });

    it('is not shown for a whiteboard started before we joined', () => {
        const store = renderButton();

        act(() => {
            store.dispatch(remoteWhiteboardHoldersChanged({ holderIdentities: ['marina'], isInitial: true }));
        });

        expect(openButton()).toBeInTheDocument();
        expect(popup()).not.toBeInTheDocument();
    });

    it('opens the whiteboard with View', () => {
        const store = renderButton();
        act(() => {
            store.dispatch(startedByMarina());
        });

        fireEvent.click(screen.getByRole('button', { name: 'View' }));

        expect(store.getState().whiteboard.isOpen).toBe(true);
        expect(popup()).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Close whiteboard' })).toHaveFocus();
    });

    it('closes with its Close button and gives focus to the whiteboard button', () => {
        const store = renderButton();
        act(() => {
            store.dispatch(startedByMarina());
        });

        fireEvent.click(screen.getByRole('button', { name: 'Close' }));

        expect(popup()).not.toBeInTheDocument();
        expect(store.getState().whiteboard.isOpen).toBe(false);
        expect(openButton()).toHaveFocus();
        expect(openButton()).not.toHaveClass('circle-button-highlight');
    });

    it('closes on Escape while focus is in it', () => {
        const store = renderButton();
        act(() => {
            store.dispatch(startedByMarina());
        });

        fireEvent.keyDown(screen.getByRole('button', { name: 'View' }), { key: 'Escape' });

        expect(popup()).not.toBeInTheDocument();
        expect(openButton()).toHaveFocus();
    });

    it('closes on Escape pressed elsewhere in the meeting and leaves focus there', () => {
        const store = renderButton(<button type="button">Elsewhere</button>);
        act(() => {
            store.dispatch(startedByMarina());
        });
        const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
        elsewhere.focus();

        fireEvent.keyDown(elsewhere, { key: 'Escape' });

        expect(popup()).not.toBeInTheDocument();
        expect(elsewhere).toHaveFocus();
    });

    it('stays open on the Escape that closes a side panel', () => {
        const onSidePanelClose = vi.fn();
        const store = renderButton(
            <SideBar aria-label="Chat" onClose={onSidePanelClose}>
                <button type="button">Send</button>
            </SideBar>
        );
        act(() => {
            store.dispatch(startedByMarina());
        });

        fireEvent.keyDown(screen.getByRole('button', { name: 'Send' }), { key: 'Escape' });

        expect(onSidePanelClose).toHaveBeenCalledTimes(1);
        expect(popup()).toBeInTheDocument();
    });

    it('stays open on the Escape that ends a text composition', () => {
        const store = renderButton(<input aria-label="Message" />);
        act(() => {
            store.dispatch(startedByMarina());
        });

        fireEvent.keyDown(screen.getByRole('textbox', { name: 'Message' }), { key: 'Escape', isComposing: true });

        expect(popup()).toBeInTheDocument();
    });

    it('closes when the whiteboard button opens the whiteboard', () => {
        const store = renderButton();
        act(() => {
            store.dispatch(startedByMarina());
        });

        fireEvent.click(openButton());

        expect(popup()).not.toBeInTheDocument();
    });

    it('stays open on a click elsewhere', () => {
        const store = renderButton();
        act(() => {
            store.dispatch(startedByMarina());
        });

        fireEvent.mouseDown(document.body);
        fireEvent.click(document.body);

        expect(popup()).toBeInTheDocument();
    });

    it('names a participant whose name is not known yet as a participant', () => {
        const store = renderButton();

        act(() => {
            store.dispatch(remoteWhiteboardHoldersChanged({ holderIdentities: ['noah'], isInitial: false }));
        });

        expect(screen.getByRole('dialog', { name: 'A participant started the whiteboard' })).toBeInTheDocument();
    });
});
