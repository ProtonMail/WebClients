import type { ReactNode } from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { useRoomContext } from '@livekit/components-react';
import type { Participant, TrackPublication } from 'livekit-client';
import { RoomEvent, VideoQuality } from 'livekit-client';

import { PAGE_SIZE, SMALL_SCREEN_PAGE_SIZE } from '@proton/meet/constants';
import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectIsNetworkDownlinkDropActive,
    selectIsNetworkDownlinkLossy,
} from '@proton/meet/store/slices/networkLoadSlice';
import {
    selectActiveSpeakerSpotlightIdentity,
    selectStageSpeakerIdentities,
} from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { selectMeetSettings, selectParticipantsWithDisabledVideos } from '@proton/meet/store/slices/settings';
import { isMobile } from '@proton/shared/lib/helpers/browser';

import { useIsNarrowSpeakerLayout } from '../../hooks/useIsNarrowSpeakerLayout';
import { useParticipantQuality } from '../../hooks/useParticipantQuality';
import { useStableCallback } from '../../hooks/useStableCallback';
import type { RegisterCameraTrackFn } from '../../utils/subscriptionManagers/CameraTrackSubscriptionManager';
import { CameraTrackSubscriptionManager } from '../../utils/subscriptionManagers/CameraTrackSubscriptionManager';

interface CameraTrackSubscriptionManagerApi {
    register: RegisterCameraTrackFn;
    unregister(publication: TrackPublication | undefined): void;
    removeForcePin(publication: TrackPublication): void;
    unsubscribeAllVideos(): Promise<void>;
    resubscribeAllVideos(): Promise<void>;
}

const CameraTrackSubscriptionManagerContext = createContext<CameraTrackSubscriptionManagerApi | null>(null);

const DEFAULT_CAPACITY = 4 * (isMobile() ? SMALL_SCREEN_PAGE_SIZE : PAGE_SIZE);

export const CameraTrackSubscriptionManagerProvider = ({ children }: { children: ReactNode }) => {
    const room = useRoomContext();
    const { disableVideos } = useMeetSelector(selectMeetSettings);
    const participantsWithDisabledVideos = useMeetSelector(selectParticipantsWithDisabledVideos);
    const participantQuality = useParticipantQuality();
    const spotlightQuality = useMeetSelector((state) =>
        selectIsNetworkDownlinkDropActive(state, 'spotlightQuality') ? VideoQuality.MEDIUM : VideoQuality.HIGH
    );
    // Resubscribing a track that froze on a lossy downlink only adds a keyframe request to the congestion. Only while
    // the loss lasts: a drop held at milder loss would otherwise leave tiles frozen for other reasons unrecovered.
    const pauseFrozenTrackResets = useMeetSelector(selectIsNetworkDownlinkLossy);

    const isNarrowSpeakerLayout = useIsNarrowSpeakerLayout();
    const activeSpeakerSpotlightIdentity = useMeetSelector(selectActiveSpeakerSpotlightIdentity);
    const stageSpeakerIdentities = useMeetSelector(selectStageSpeakerIdentities);

    const spotlightParticipantIdentities = useMemo(() => {
        if (activeSpeakerSpotlightIdentity === undefined) {
            return [];
        }

        return isNarrowSpeakerLayout ? stageSpeakerIdentities : [activeSpeakerSpotlightIdentity];
    }, [activeSpeakerSpotlightIdentity, isNarrowSpeakerLayout, stageSpeakerIdentities]);
    const { reportMeetError } = useMeetErrorReporting();

    const [manager, setManager] = useState(
        () => new CameraTrackSubscriptionManager(DEFAULT_CAPACITY, room, reportMeetError)
    );

    useEffect(() => {
        manager.setPolicy({
            disableVideos,
            participantsWithDisabledVideos,
            participantQuality,
            spotlightQuality,
            pauseFrozenTrackResets,
        });
    }, [
        manager,
        disableVideos,
        participantsWithDisabledVideos,
        participantQuality,
        spotlightQuality,
        pauseFrozenTrackResets,
    ]);

    useEffect(() => {
        manager.setSpotlightParticipantIdentities(spotlightParticipantIdentities);
    }, [manager, spotlightParticipantIdentities]);

    // Handle room disconnection - destroy cache and create a new one
    const handleDisconnected = useStableCallback(() => {
        manager.destroy();

        const newManager = new CameraTrackSubscriptionManager(DEFAULT_CAPACITY, room, reportMeetError);
        newManager.setPolicy({
            disableVideos,
            participantsWithDisabledVideos,
            participantQuality,
            spotlightQuality,
            pauseFrozenTrackResets,
        });
        newManager.setSpotlightParticipantIdentities(spotlightParticipantIdentities);
        newManager.setupReconcileLoop();
        setManager(newManager);
    });

    useEffect(() => {
        room.on(RoomEvent.Disconnected, handleDisconnected);
        return () => {
            room.off(RoomEvent.Disconnected, handleDisconnected);
        };
    }, [room, handleDisconnected]);

    const cleanupManager = useStableCallback(() => {
        manager.destroy();
    });

    // Cleanup on unmount
    useEffect(() => {
        manager.setupReconcileLoop();

        return () => {
            cleanupManager();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const handleTrackUnpublished = (publication: TrackPublication, _participant: Participant) => {
            manager.handleTrackUnpublished(publication);
        };

        room.on(RoomEvent.TrackUnpublished, handleTrackUnpublished);
        return () => {
            room.off(RoomEvent.TrackUnpublished, handleTrackUnpublished);
        };
    }, [manager, room]);

    const register = useCallback<RegisterCameraTrackFn>(
        (publication, participantIdentity, forcePin) => {
            manager.register(publication, participantIdentity, forcePin);
        },
        [manager]
    );

    const unregister = useCallback(
        (publication: TrackPublication | undefined) => {
            manager.unregister(publication);
        },
        [manager]
    );

    const removeForcePin = useCallback(
        (publication: TrackPublication) => {
            manager.removeForcePin(publication);
        },
        [manager]
    );

    const unsubscribeAllVideos = useCallback(async () => {
        await manager.unsubscribeAllVideos();
    }, [manager]);

    const resubscribeAllVideos = useCallback(async () => {
        await manager.resubscribeAllVideos();
    }, [manager]);

    const value = useMemo<CameraTrackSubscriptionManagerApi>(
        () => ({ register, unregister, removeForcePin, unsubscribeAllVideos, resubscribeAllVideos }),
        [register, unregister, removeForcePin, unsubscribeAllVideos, resubscribeAllVideos]
    );

    return (
        <CameraTrackSubscriptionManagerContext.Provider value={value}>
            {children}
        </CameraTrackSubscriptionManagerContext.Provider>
    );
};

export const useCameraTrackSubscriptionManager = () => {
    const ctx = useContext(CameraTrackSubscriptionManagerContext);
    if (!ctx) {
        throw new Error('useCameraTrackSubscriptionManager must be used within CameraTrackSubscriptionManagerProvider');
    }
    return ctx;
};
