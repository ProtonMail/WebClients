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

const cameraPublication = { trackSid: 'TR_camera', track: { isMuted: false } } as unknown as TrackPublication;
let isCameraOn = false;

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
    useFlag: () => false,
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
