import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, screen, within } from '@testing-library/react';

import { rootReducer } from '@proton/meet/store/rootReducer';
import {
    addActiveSpeakers,
    mergeParticipantDecryptedNameMap,
    setLocalParticipantIdentity,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { setSortedParticipantIdentities } from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { setSelfView } from '@proton/meet/store/slices/settings';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';
import { useFlag } from '@proton/unleash/useFlag';

import { SpeakerLayout } from './SpeakerLayout';

const viewport = vi.hoisted(() => ({ viewportWidth: {} as Record<string, boolean> }));

vi.mock('@proton/components/hooks/useActiveBreakpoint', () => ({
    default: () => viewport,
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: vi.fn(),
}));

vi.mock('@livekit/components-react', () => ({
    useLocalParticipant: () => ({ localParticipant: { identity: 'me' } }),
}));

vi.mock('../../../contexts/ParticipantsProvider/SortedParticipantsProvider', () => ({
    useParticipantsMapContext: () =>
        new Map(['me', 'alice', 'bob', 'carol'].map((identity) => [identity, { identity }])),
}));

vi.mock('../../../hooks/useElementSize', () => ({
    useElementSize: () => ({ width: 400, height: 700 }),
}));

vi.mock('./shared/ParticipantTile/ParticipantTile', () => ({
    ParticipantTile: ({ participant }: { participant: { identity: string } }) => (
        <div aria-label={participant.identity} role="group">
            <button type="button">Lower participant's hand</button>
        </div>
    ),
}));

const SELF_VIEW_NAME = 'Your self view. Use the arrow keys, or tap it, to move it to another corner.';

const renderSpeakerLayout = ({
    breakpoint,
    identities = ['me', 'alice', 'bob', 'carol'],
    isFloatingSelfViewTileEnabled = true,
}: {
    breakpoint: 'small' | 'large';
    identities?: string[];
    isFloatingSelfViewTileEnabled?: boolean;
}) => {
    viewport.viewportWidth = breakpoint === 'small' ? { small: true, '<=small': true } : { large: true };
    vi.mocked(useFlag).mockImplementation(
        (flag) => flag === 'MeetSpeakerLayoutFloatingSelfViewTile' && isFloatingSelfViewTileEnabled
    );

    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setLocalParticipantIdentity('me'));
    store.dispatch(setSortedParticipantIdentities(identities));
    store.dispatch(mergeParticipantDecryptedNameMap({ me: 'Me', alice: 'Alice', bob: 'Bob', carol: 'Carol' }));

    render(
        <Provider context={ProtonStoreContext} store={store}>
            <SpeakerLayout />
        </Provider>
    );

    return (...actions: Parameters<typeof store.dispatch>[0][]) =>
        act(() => {
            actions.forEach((action) => store.dispatch(action));
        });
};

const getStageTileNames = (stage: HTMLElement) =>
    within(stage)
        .getAllByRole('group')
        .filter((tile) => !tile.closest('[role="application"]'))
        .map((tile) => tile.getAttribute('aria-label'));

describe('SpeakerLayout on small screens', () => {
    it('shows the first other participant and your floating self view before anyone spoke', () => {
        renderSpeakerLayout({ breakpoint: 'small' });

        const stage = screen.getByRole('region', { name: 'Alice is the active speaker' });
        expect(getStageTileNames(stage)).toEqual(['alice']);
        const selfView = screen.getByRole('application', { name: SELF_VIEW_NAME });
        expect(within(selfView).getByRole('group', { name: 'me' })).toBeInTheDocument();
    });

    it('shows one tile for one active speaker and two once a second one spoke', () => {
        const dispatch = renderSpeakerLayout({ breakpoint: 'small' });

        dispatch(addActiveSpeakers(['bob']));
        expect(getStageTileNames(screen.getByRole('region', { name: 'Bob is the active speaker' }))).toEqual(['bob']);

        dispatch(addActiveSpeakers(['carol']));
        expect(
            getStageTileNames(screen.getByRole('region', { name: 'Bob and Carol are the active speakers' }))
        ).toEqual(['bob', 'carol']);
        expect(screen.getByRole('application', { name: SELF_VIEW_NAME })).toBeInTheDocument();
    });

    it('shows you on the stage without a floating self view when you are alone', () => {
        renderSpeakerLayout({ breakpoint: 'small', identities: ['me'] });

        expect(getStageTileNames(screen.getByRole('region', { name: 'Me is the active speaker' }))).toEqual(['me']);
        expect(screen.queryByRole('application')).not.toBeInTheDocument();
    });

    it('moves the focus to the stage when the focused self view goes away because the last other participant left', () => {
        const dispatch = renderSpeakerLayout({ breakpoint: 'small' });
        screen.getByRole('application', { name: SELF_VIEW_NAME }).focus();

        dispatch(setSortedParticipantIdentities(['me']));

        expect(screen.queryByRole('application')).not.toBeInTheDocument();
        expect(document.body).not.toHaveFocus();
        expect(screen.getByRole('region', { name: 'Me is the active speaker' })).toContainElement(
            document.activeElement as HTMLElement
        );
    });

    it('hides the floating self view when the self view setting is off', () => {
        const dispatch = renderSpeakerLayout({ breakpoint: 'small' });

        dispatch(setSelfView(false));

        expect(screen.queryByRole('application')).not.toBeInTheDocument();
    });

    it('keeps a single active speaker tile and no floating self view when the floating self view tile flag is off', () => {
        const dispatch = renderSpeakerLayout({ breakpoint: 'small', isFloatingSelfViewTileEnabled: false });

        dispatch(addActiveSpeakers(['bob']), addActiveSpeakers(['carol']));

        expect(getStageTileNames(screen.getByRole('region', { name: 'Carol is the active speaker' }))).toEqual([
            'carol',
        ]);
        expect(screen.queryByRole('application')).not.toBeInTheDocument();
    });
});

describe('SpeakerLayout on large screens', () => {
    it('keeps a single active speaker tile and no floating self view', () => {
        const dispatch = renderSpeakerLayout({ breakpoint: 'large' });

        dispatch(addActiveSpeakers(['bob']), addActiveSpeakers(['carol']));

        expect(getStageTileNames(screen.getByRole('region', { name: 'Carol is the active speaker' }))).toEqual([
            'carol',
        ]);
        expect(screen.queryByRole('application')).not.toBeInTheDocument();
    });
});

describe('Floating self view', () => {
    const PRIMARY_POINTER = { pointerId: 1, isPrimary: true };
    const BOTTOM_RIGHT_TRANSLATE = 'translate(243px, 495px)';

    const drag = async (
        target: Element,
        { from, to, button = 0 }: { from: { x: number; y: number }; to: { x: number; y: number }; button?: number }
    ) => {
        fireEvent.pointerDown(target, { ...PRIMARY_POINTER, button, clientX: from.x, clientY: from.y });
        fireEvent.pointerMove(target, { ...PRIMARY_POINTER, clientX: to.x, clientY: to.y });
        await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    };

    const getSelfView = () => screen.getByRole('application', { name: SELF_VIEW_NAME });
    const getSelfViewSize = () => ({
        width: getSelfView().style.getPropertyValue('--w-custom'),
        height: getSelfView().style.getPropertyValue('--h-custom'),
    });

    it('is a 3:4 portrait as tall as one gallery tile', () => {
        renderSpeakerLayout({ breakpoint: 'small' });

        expect(getSelfViewSize()).toEqual({ width: '146px', height: '194px' });
    });

    it('starts in the bottom right corner', () => {
        renderSpeakerLayout({ breakpoint: 'small' });

        expect(getSelfView()).toHaveAttribute('data-corner', 'bottom-right');
    });

    it('moves between corners with the arrow keys and keeps the focus', () => {
        renderSpeakerLayout({ breakpoint: 'small' });
        const selfView = getSelfView();
        selfView.focus();

        fireEvent.keyDown(selfView, { key: 'ArrowUp' });
        expect(selfView).toHaveAttribute('data-corner', 'top-right');

        fireEvent.keyDown(selfView, { key: 'ArrowLeft' });
        expect(selfView).toHaveAttribute('data-corner', 'top-left');

        fireEvent.keyDown(selfView, { key: 'ArrowDown' });
        expect(selfView).toHaveAttribute('data-corner', 'bottom-left');

        fireEvent.keyDown(selfView, { key: 'ArrowRight' });
        expect(selfView).toHaveAttribute('data-corner', 'bottom-right');
        expect(selfView).toHaveFocus();
    });

    it('ignores the arrow keys pressed with a modifier, which belong to the browser', () => {
        renderSpeakerLayout({ breakpoint: 'small' });
        const selfView = getSelfView();

        const notPrevented = [
            fireEvent.keyDown(selfView, { key: 'ArrowLeft', altKey: true }),
            fireEvent.keyDown(selfView, { key: 'ArrowUp', ctrlKey: true }),
            fireEvent.keyDown(selfView, { key: 'ArrowUp', metaKey: true }),
        ];

        expect(notPrevented).toEqual([true, true, true]);
        expect(selfView).toHaveAttribute('data-corner', 'bottom-right');
    });

    it('moves to the next corner clockwise when tapped', () => {
        renderSpeakerLayout({ breakpoint: 'small' });
        const selfView = getSelfView();

        fireEvent.click(selfView);
        expect(selfView).toHaveAttribute('data-corner', 'bottom-left');

        fireEvent.click(selfView);
        expect(selfView).toHaveAttribute('data-corner', 'top-left');

        fireEvent.click(selfView);
        expect(selfView).toHaveAttribute('data-corner', 'top-right');

        fireEvent.click(selfView);
        expect(selfView).toHaveAttribute('data-corner', 'bottom-right');
    });

    it('follows the pointer while dragged and snaps to the corner nearest to where it is dropped', async () => {
        renderSpeakerLayout({ breakpoint: 'small' });
        const selfView = getSelfView();
        expect(selfView.style.transform).toBe(BOTTOM_RIGHT_TRANSLATE);

        await drag(selfView, { from: { x: 300, y: 600 }, to: { x: 100, y: 200 } });
        expect(selfView.style.transform).toBe('translate(43px, 95px)');

        fireEvent.pointerUp(selfView, { ...PRIMARY_POINTER, clientX: 100, clientY: 200 });
        expect(selfView).toHaveAttribute('data-corner', 'top-left');
    });

    it('goes back to its corner when dropped close to it', async () => {
        renderSpeakerLayout({ breakpoint: 'small' });
        const selfView = getSelfView();

        await drag(selfView, { from: { x: 300, y: 600 }, to: { x: 260, y: 560 } });
        expect(selfView.style.transform).toBe('translate(203px, 455px)');

        fireEvent.pointerUp(selfView, { ...PRIMARY_POINTER, clientX: 260, clientY: 560 });
        expect(selfView).toHaveAttribute('data-corner', 'bottom-right');
        expect(selfView.style.transform).toBe(BOTTOM_RIGHT_TRANSLATE);
    });

    it('goes back to its corner when the drag is canceled', async () => {
        renderSpeakerLayout({ breakpoint: 'small' });
        const selfView = getSelfView();

        await drag(selfView, { from: { x: 300, y: 600 }, to: { x: 100, y: 200 } });
        fireEvent.pointerCancel(selfView, PRIMARY_POINTER);

        expect(selfView).toHaveAttribute('data-corner', 'bottom-right');
        expect(selfView.style.transform).toBe(BOTTOM_RIGHT_TRANSLATE);
    });

    it('does not move with a button other than the primary one', async () => {
        renderSpeakerLayout({ breakpoint: 'small' });
        const selfView = getSelfView();

        await drag(selfView, { from: { x: 300, y: 600 }, to: { x: 100, y: 200 }, button: 2 });
        fireEvent.pointerUp(selfView, { ...PRIMARY_POINTER, button: 2, clientX: 100, clientY: 200 });

        expect(selfView).toHaveAttribute('data-corner', 'bottom-right');
        expect(selfView.style.transform).toBe(BOTTOM_RIGHT_TRANSLATE);
    });

    it('leaves a press on a button inside the tile to that button', async () => {
        renderSpeakerLayout({ breakpoint: 'small' });
        const selfView = getSelfView();
        const button = within(selfView).getByRole('button', { name: "Lower participant's hand" });

        await drag(button, { from: { x: 300, y: 600 }, to: { x: 100, y: 200 } });
        expect(selfView.style.transform).toBe(BOTTOM_RIGHT_TRANSLATE);

        fireEvent.pointerUp(button, { ...PRIMARY_POINTER, clientX: 100, clientY: 200 });
        fireEvent.click(button);
        expect(selfView).toHaveAttribute('data-corner', 'bottom-right');
    });

    it('snaps to where a flick is released even before the next frame', () => {
        renderSpeakerLayout({ breakpoint: 'small' });
        const selfView = getSelfView();

        fireEvent.pointerDown(selfView, { ...PRIMARY_POINTER, button: 0, clientX: 300, clientY: 600 });
        fireEvent.pointerMove(selfView, { ...PRIMARY_POINTER, clientX: 100, clientY: 200 });
        fireEvent.pointerUp(selfView, { ...PRIMARY_POINTER, clientX: 100, clientY: 200 });

        expect(selfView).toHaveAttribute('data-corner', 'top-left');
    });

    it('snaps from the release point when the last move lands in the same frame as the release', async () => {
        renderSpeakerLayout({ breakpoint: 'small' });
        const selfView = getSelfView();

        await drag(selfView, { from: { x: 300, y: 600 }, to: { x: 260, y: 560 } });
        expect(selfView.style.transform).toBe('translate(203px, 455px)');

        fireEvent.pointerMove(selfView, { ...PRIMARY_POINTER, clientX: 100, clientY: 200 });
        fireEvent.pointerUp(selfView, { ...PRIMARY_POINTER, clientX: 100, clientY: 200 });

        expect(selfView).toHaveAttribute('data-corner', 'top-left');
    });
});
