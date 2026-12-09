import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { render } from '@testing-library/react';
import { ConnectionState } from 'livekit-client';

import { rootReducer } from '@proton/meet/store/rootReducer';
import { ParticipantsLayouts, setParticipantsLayout } from '@proton/meet/store/slices/layoutSlice';
import {
    addActiveSpeakers,
    setLocalParticipantIdentity,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { setSortedParticipantIdentities } from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';
import { useFlag } from '@proton/unleash/useFlag';

import { CameraTrackSubscriptionManager } from '../../utils/subscriptionManagers/CameraTrackSubscriptionManager';
import { CameraTrackSubscriptionManagerProvider } from './CameraTrackSubscriptionManagerProvider';

const viewport = vi.hoisted(() => ({ viewportWidth: {} as Record<string, boolean> }));

vi.mock('@proton/components/hooks/useActiveBreakpoint', () => ({
    default: () => viewport,
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: vi.fn(),
}));

vi.mock('@livekit/components-react', () => ({
    useRoomContext: () => ({ state: ConnectionState.Connected, on: () => {}, off: () => {} }),
}));

vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({
    useMeetErrorReporting: () => ({ reportMeetError: () => {} }),
}));

vi.mock('../../hooks/useParticipantQuality', () => ({
    useParticipantQuality: () => undefined,
}));

const renderProviderAfterTwoSpeakers = ({
    breakpoint,
    participantsLayout,
    isFloatingSelfViewTileEnabled = true,
}: {
    breakpoint: 'small' | 'large';
    participantsLayout: ParticipantsLayouts;
    isFloatingSelfViewTileEnabled?: boolean;
}) => {
    viewport.viewportWidth = breakpoint === 'small' ? { small: true, '<=small': true } : { large: true };
    vi.mocked(useFlag).mockImplementation(
        (flag) => flag === 'MeetSpeakerLayoutFloatingSelfViewTile' && isFloatingSelfViewTileEnabled
    );

    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setLocalParticipantIdentity('me'));
    store.dispatch(setSortedParticipantIdentities(['me', 'alice', 'bob', 'carol']));
    store.dispatch(setParticipantsLayout(participantsLayout));
    store.dispatch(addActiveSpeakers(['carol']));
    store.dispatch(addActiveSpeakers(['bob']));

    render(
        <Provider context={ProtonStoreContext} store={store}>
            <CameraTrackSubscriptionManagerProvider>{null}</CameraTrackSubscriptionManagerProvider>
        </Provider>
    );
};

describe('CameraTrackSubscriptionManagerProvider', () => {
    const setSpotlightParticipantIdentities = vi.spyOn(
        CameraTrackSubscriptionManager.prototype,
        'setSpotlightParticipantIdentities'
    );

    beforeEach(() => {
        setSpotlightParticipantIdentities.mockClear();
    });

    it('streams both stage speakers in high quality on small screens', () => {
        renderProviderAfterTwoSpeakers({ breakpoint: 'small', participantsLayout: ParticipantsLayouts.Speaker });

        expect(setSpotlightParticipantIdentities).toHaveBeenLastCalledWith(['bob', 'carol']);
    });

    it('streams only the latest speaker in high quality on small screens when the floating self view tile flag is off', () => {
        renderProviderAfterTwoSpeakers({
            breakpoint: 'small',
            participantsLayout: ParticipantsLayouts.Speaker,
            isFloatingSelfViewTileEnabled: false,
        });

        expect(setSpotlightParticipantIdentities).toHaveBeenLastCalledWith(['bob']);
    });

    it('streams only the latest speaker in high quality on large screens', () => {
        renderProviderAfterTwoSpeakers({ breakpoint: 'large', participantsLayout: ParticipantsLayouts.Speaker });

        expect(setSpotlightParticipantIdentities).toHaveBeenLastCalledWith(['bob']);
    });

    it('streams no spotlight participant in the gallery layout on small screens', () => {
        renderProviderAfterTwoSpeakers({ breakpoint: 'small', participantsLayout: ParticipantsLayouts.Gallery });

        expect(setSpotlightParticipantIdentities).toHaveBeenLastCalledWith([]);
    });
});
