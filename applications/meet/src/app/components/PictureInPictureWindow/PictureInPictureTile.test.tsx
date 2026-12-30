import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, render, screen } from '@testing-library/react';
import type { Participant, TrackPublication } from 'livekit-client';
import { Track } from 'livekit-client';

import { chatAndReactionsReducer, raiseHand } from '@proton/meet/store/slices/chatAndReactionsSlice';
import { connectionReducer, setIsWebsocketReconnecting } from '@proton/meet/store/slices/connectionSlice';
import { currentMeetingReducer } from '@proton/meet/store/slices/currentMeeting';
import { deviceManagementReducer } from '@proton/meet/store/slices/deviceManagementSlice';
import {
    mergeParticipantDecryptedNameMap,
    participantsReducer,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { settingsReducer } from '@proton/meet/store/slices/settings';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { RAISE_HAND_EMOJI } from '../../constants';
import { PictureInPictureTile } from './PictureInPictureTile';

const REMOTE_IDENTITY = 'remote';

const cameraPublication = {
    trackSid: 'TR_camera',
    isEnabled: true,
    track: { isMuted: false },
} as unknown as TrackPublication;
let isCameraOn = false;
let isFrozenVideoIndicatorEnabled = false;

vi.mock('@livekit/components-react', () => ({
    useParticipantTracks: ([source]: Track.Source[]) =>
        source === Track.Source.Camera && isCameraOn ? [{ publication: cameraPublication }] : [],
    useIsSpeaking: () => false,
    VideoTrack: () => 'camera video',
}));

const cameraTrackSubscriptionManager = { register: vi.fn(), unregister: vi.fn(), removeForcePin: vi.fn() };

vi.mock('../../contexts/CameraTrackSubscriptionCacheProvider/CameraTrackSubscriptionManagerProvider', () => ({
    useCameraTrackSubscriptionManager: () => cameraTrackSubscriptionManager,
}));

vi.mock('../../utils/e2eeRecovery/inboundRtpStats', () => ({
    readInboundRtp: async () => ({ framesDecoded: 10 }),
}));

vi.mock('../../contexts/MediaManagementProvider/MediaManagementContext', () => ({
    useMediaManagementContext: () => ({ facingMode: 'user' }),
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: (flag: string) => flag === 'MeetFrozenVideoIndicator' && isFrozenVideoIndicatorEnabled,
}));

const renderTile = ({ isHandRaised = false }: { isHandRaised?: boolean } = {}) => {
    const store = configureStore({
        reducer: {
            ...connectionReducer,
            ...participantsReducer,
            ...chatAndReactionsReducer,
            ...currentMeetingReducer,
            ...deviceManagementReducer,
            ...settingsReducer,
        },
    });
    store.dispatch(mergeParticipantDecryptedNameMap({ [REMOTE_IDENTITY]: 'Lin Park' }));
    if (isHandRaised) {
        store.dispatch(raiseHand(REMOTE_IDENTITY));
    }

    const { unmount } = render(
        <Provider context={ProtonStoreContext} store={store}>
            <PictureInPictureTile
                participant={{ identity: REMOTE_IDENTITY, isLocal: false } as Participant}
                size="small"
            />
        </Provider>
    );

    return { store, unmount };
};

describe('PictureInPictureTile', () => {
    beforeEach(() => {
        isCameraOn = false;
        isFrozenVideoIndicatorEnabled = false;
        (cameraPublication as unknown as { isEnabled: boolean }).isEnabled = true;
        vi.clearAllMocks();
    });

    it('shows the raised hand emoji, and says the hand is raised in the tile name', () => {
        renderTile({ isHandRaised: true });

        expect(screen.getByText(RAISE_HAND_EMOJI)).toBeInTheDocument();
        expect(screen.getByRole('group', { name: /^Lin Park, .*hand raised$/ })).toBeInTheDocument();
    });

    it('shows no hand while it is lowered', () => {
        renderTile({ isHandRaised: false });

        expect(screen.queryByText(RAISE_HAND_EMOJI)).not.toBeInTheDocument();
        expect(screen.getByRole('group', { name: /^Lin Park/ })).not.toHaveAccessibleName(/hand raised/);
    });

    describe('with the camera on', () => {
        beforeEach(() => {
            isCameraOn = true;
            vi.useFakeTimers();
        });

        afterEach(() => {
            vi.useRealTimers();
            vi.restoreAllMocks();
        });

        it('replaces the video with the placeholder while a reconnect stalls it, as the call does', async () => {
            const { store } = renderTile();
            expect(screen.getByText('camera video')).toBeInTheDocument();

            await act(async () => {
                store.dispatch(setIsWebsocketReconnecting(true));
            });
            await act(async () => {
                await vi.advanceTimersByTimeAsync(1_000);
            });

            expect(screen.queryByText('camera video')).not.toBeInTheDocument();
            expect(screen.getByText('Reconnecting…')).toBeInTheDocument();
            expect(screen.getByRole('group', { name: /^Lin Park, .*camera off/ })).toBeInTheDocument();
        });

        it('covers a video whose frames stopped with the placeholder, even with the call tab hidden', async () => {
            isFrozenVideoIndicatorEnabled = true;
            // The Picture-in-Picture window is the one place the call shows while its tab is in the background
            vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
            renderTile();

            // Two samples without new frames, then the wait before the video counts as lost
            await act(async () => {
                await vi.advanceTimersByTimeAsync(2_000);
            });
            await act(async () => {
                await vi.advanceTimersByTimeAsync(5_000);
            });

            expect(screen.getByText('camera video')).toBeInTheDocument();
            expect(screen.getByRole('group', { name: /^Lin Park, .*poor connection/ })).toBeInTheDocument();
            expect(screen.getByText('LP')).toBeInTheDocument();
        });

        it('starts watching a camera the subscription manager enables after the tile rendered', async () => {
            isFrozenVideoIndicatorEnabled = true;
            // As on returning to the tab, where videos are re-enabled after a debounce, without a re-render
            (cameraPublication as unknown as { isEnabled: boolean }).isEnabled = false;
            renderTile();
            await act(async () => {
                await vi.advanceTimersByTimeAsync(7_000);
            });
            expect(screen.queryByText('LP')).not.toBeInTheDocument();

            (cameraPublication as unknown as { isEnabled: boolean }).isEnabled = true;
            // One step per second: the read that notices it, two samples without new frames, the wait before lost
            for (let second = 0; second < 9; second += 1) {
                await act(async () => {
                    await vi.advanceTimersByTimeAsync(1_000);
                });
            }

            expect(screen.getByRole('group', { name: /^Lin Park, .*poor connection/ })).toBeInTheDocument();
            expect(screen.getByText('LP')).toBeInTheDocument();
        });

        it('only drops its own pin on the camera when it closes, so the call keeps receiving it', () => {
            const { unmount } = renderTile();
            expect(cameraTrackSubscriptionManager.register).toHaveBeenCalledWith(
                cameraPublication,
                REMOTE_IDENTITY,
                true
            );

            unmount();

            expect(cameraTrackSubscriptionManager.removeForcePin).toHaveBeenCalledWith(cameraPublication);
            expect(cameraTrackSubscriptionManager.unregister).not.toHaveBeenCalled();
        });
    });
});
