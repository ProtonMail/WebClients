import type { Room, TrackPublication } from 'livekit-client';
import { ConnectionState, RemoteTrackPublication, Track, VideoQuality } from 'livekit-client';
import debounce from 'lodash/debounce';

import { meetingLogger } from '@proton/meet/utils/meetingLogger';
import { isDocumentVisible } from '@proton/shared/lib/helpers/dom';
import { wait } from '@proton/shared/lib/helpers/promise';

import { readInboundRtp } from '../e2eeRecovery/inboundRtpStats';
import type { ReportError } from '../e2eeRecovery/types';

export type RegisterCameraTrackFn = (
    publication: TrackPublication | undefined,
    participantIdentity?: string,
    forcePin?: boolean
) => void;

interface CacheEntry {
    publication: RemoteTrackPublication;
    pinned: boolean;
    forcePinned: boolean;
    spotlightPinned: boolean;
    participantIdentity?: string;
    isEnqueued: boolean;
}

const isHeld = (entry: CacheEntry) => entry.pinned || entry.spotlightPinned;

// Stalls such as a missing E2EE key are not fixed by resubscribing, so stop after a few attempts
// until the track decodes frames again.
const MAX_FROZEN_TRACK_RESETS = 3;

const CHECKS_WITHOUT_FRAMES_DECODED_BEFORE_RESET = 3;

const SUBSCRIPTION_SETTLE_MS = 300;

const removeValueInPlace = (arr: string[], value: string) => {
    const idx = arr.indexOf(value);
    if (idx !== -1) {
        arr.splice(idx, 1);
    }
};

export class CameraTrackSubscriptionManager {
    private capacity: number = 0;
    private room: Room;
    private cacheOrderByRecencyTrackSids: string[] = [];
    private entriesByTrackSid = new Map<string, CacheEntry>();
    private pendingSubscriptionWorkTrackSids: string[] = [];
    private reconcileInterval: NodeJS.Timeout | null = null;
    private lastFramesDecodedByTrackSid = new Map<string, number>();
    private checksWithoutFramesDecodedByTrackSid = new Map<string, number>();
    private frozenTrackResetsByTrackSid = new Map<string, number>();
    private isCheckingFrozenTracks = false;
    // Serializes all operations that touch LiveKit publications (subscribe/enable/quality/reset).
    private operationChain: Promise<void> = Promise.resolve();

    private disableVideos = false;
    private participantsWithDisabledVideos: string[] = [];
    private participantQuality: VideoQuality | undefined;
    private spotlightQuality: VideoQuality = VideoQuality.HIGH;
    private pauseFrozenTrackResets = false;
    private spotlightParticipantIdentities = new Set<string>();
    private videosPaused = false;
    private trackSidsFailingToUpdate = new Set<string>();
    private reportError?: ReportError;

    constructor(capacity: number, room: Room, reportError?: ReportError) {
        this.capacity = capacity;
        this.room = room;
        this.reportError = reportError;
    }

    private processSubscriptionQueueWhenSettled = debounce(() => {
        void this.runSerialized(() => this.processSubscriptionQueue());
    }, SUBSCRIPTION_SETTLE_MS);

    private runSerialized(op: () => Promise<void> | void) {
        this.operationChain = this.operationChain
            .then(() => Promise.resolve(op()))
            .catch((error) => {
                this.reportError?.('CameraTrackSubscriptionManager: serialized operation threw', {
                    context: { error },
                });
            });
        return this.operationChain;
    }

    setPolicy({
        disableVideos,
        participantsWithDisabledVideos,
        participantQuality,
        spotlightQuality,
        pauseFrozenTrackResets,
    }: {
        disableVideos: boolean;
        participantsWithDisabledVideos: string[];
        participantQuality: VideoQuality | undefined;
        spotlightQuality: VideoQuality;
        pauseFrozenTrackResets: boolean;
    }) {
        this.disableVideos = disableVideos;
        this.participantsWithDisabledVideos = participantsWithDisabledVideos;
        this.participantQuality = participantQuality;
        this.spotlightQuality = spotlightQuality;
        this.pauseFrozenTrackResets = pauseFrozenTrackResets;

        void this.reconcileHeldEntries();
    }

    setSpotlightParticipantIdentities(spotlightParticipantIdentities: string[]) {
        const nextSpotlightParticipantIdentities = new Set(spotlightParticipantIdentities);
        const isUnchanged =
            nextSpotlightParticipantIdentities.size === this.spotlightParticipantIdentities.size &&
            spotlightParticipantIdentities.every((identity) => this.spotlightParticipantIdentities.has(identity));

        if (isUnchanged) {
            return;
        }

        const previouslySpotlighted = Array.from(this.entriesByTrackSid.values()).filter(
            (entry) => entry.spotlightPinned
        );

        this.spotlightParticipantIdentities = nextSpotlightParticipantIdentities;

        for (const entry of previouslySpotlighted) {
            entry.spotlightPinned = false;
        }

        const spotlighted = Array.from(this.entriesByTrackSid.values()).filter((entry) =>
            this.isSpotlightIdentity(entry.participantIdentity)
        );

        for (const entry of spotlighted) {
            entry.spotlightPinned = true;
        }

        for (const entry of previouslySpotlighted) {
            if (!isHeld(entry)) {
                this.unregister(entry.publication);
            }
        }

        for (const entry of [...previouslySpotlighted, ...spotlighted]) {
            this.enqueueHeldEntry(entry);
        }
        void this.runSerialized(() => this.processSubscriptionQueue());
    }

    private isSpotlightIdentity(participantIdentity: string | undefined) {
        return participantIdentity !== undefined && this.spotlightParticipantIdentities.has(participantIdentity);
    }

    register(publication: TrackPublication | undefined, participantIdentity?: string, forcePin: boolean = false) {
        if (!(publication instanceof RemoteTrackPublication)) {
            return;
        }
        if (publication.source !== Track.Source.Camera) {
            return;
        }

        const trackSid = publication.trackSid;
        if (!trackSid) {
            return;
        }

        const existing = this.entriesByTrackSid.get(trackSid);
        if (existing) {
            existing.publication = publication;
            existing.pinned = true;
            existing.forcePinned = forcePin ? forcePin : existing.forcePinned;
            if (participantIdentity) {
                existing.participantIdentity = participantIdentity;
            }
            existing.spotlightPinned = this.isSpotlightIdentity(existing.participantIdentity);
        } else {
            this.entriesByTrackSid.set(trackSid, {
                publication,
                pinned: true,
                participantIdentity,
                isEnqueued: false,
                forcePinned: forcePin,
                spotlightPinned: this.isSpotlightIdentity(participantIdentity),
            });
        }

        if (participantIdentity) {
            this.enqueueSubscriptionWork(trackSid);
            this.processSubscriptionQueueWhenSettled();
        }

        this.markMostRecentlyUsed(trackSid);
    }

    unregister(publication: TrackPublication | undefined) {
        if (!(publication instanceof RemoteTrackPublication)) {
            return;
        }
        if (publication.source !== Track.Source.Camera) {
            return;
        }

        const trackSid = publication.trackSid;
        if (!trackSid) {
            return;
        }

        const entry = this.entriesByTrackSid.get(trackSid);

        if (entry?.forcePinned) {
            this.maybeEvict();
            return;
        }

        if (entry) {
            entry.pinned = false;

            if (entry.spotlightPinned) {
                this.markMostRecentlyUsed(trackSid);
                this.maybeEvict();
                return;
            }

            entry.participantIdentity = undefined;
            if (entry.isEnqueued) {
                entry.isEnqueued = false;
                removeValueInPlace(this.pendingSubscriptionWorkTrackSids, trackSid);
            }
        }

        if (!publication.isDesired) {
            this.removeTrackSidEverywhere(trackSid);
            return;
        }

        if (entry) {
            this.markMostRecentlyUsed(trackSid);
        }

        void this.runSerialized(() => {
            try {
                publication.setEnabled(false);
            } catch (error) {
                meetingLogger.error('Error disabling publication', error);
            }
        });

        this.maybeEvict();
    }

    removeForcePin(publication: TrackPublication) {
        const entry = this.entriesByTrackSid.get(publication.trackSid);
        if (entry?.forcePinned) {
            entry.forcePinned = false;
        }
    }

    handleTrackUnpublished(publication: TrackPublication) {
        if (!(publication instanceof RemoteTrackPublication)) {
            return;
        }
        if (publication.source !== Track.Source.Camera) {
            return;
        }
        this.removeTrackSidEverywhere(publication.trackSid);
    }

    async resetQueueManagedVideoTrack(publication: RemoteTrackPublication) {
        await this.runSerialized(async () => {
            const entry = this.entriesByTrackSid.get(publication.trackSid);
            const participantIdentity = entry?.participantIdentity;
            if (!entry || !participantIdentity) {
                return;
            }

            publication.setEnabled(false);
            await wait(100);
            publication.setSubscribed(false);
            await wait(100);

            this.enqueueSubscriptionWork(publication.trackSid);
            this.processSubscriptionQueueWhenSettled();
        });
    }

    private markMostRecentlyUsed(trackSid: string) {
        removeValueInPlace(this.cacheOrderByRecencyTrackSids, trackSid);
        this.cacheOrderByRecencyTrackSids.unshift(trackSid);
    }

    private removeTrackSidEverywhere(trackSid: string) {
        const entry = this.entriesByTrackSid.get(trackSid);
        if (entry?.isEnqueued) {
            removeValueInPlace(this.pendingSubscriptionWorkTrackSids, trackSid);
        }
        this.entriesByTrackSid.delete(trackSid);
        this.lastFramesDecodedByTrackSid.delete(trackSid);
        this.checksWithoutFramesDecodedByTrackSid.delete(trackSid);
        this.frozenTrackResetsByTrackSid.delete(trackSid);
        removeValueInPlace(this.cacheOrderByRecencyTrackSids, trackSid);
    }

    private enqueueSubscriptionWork(trackSid: string) {
        const entry = this.entriesByTrackSid.get(trackSid);
        if (!entry || entry.isEnqueued) {
            return;
        }
        entry.isEnqueued = true;
        this.pendingSubscriptionWorkTrackSids.push(trackSid);
    }

    private enqueueHeldEntry(entry: CacheEntry) {
        if (isHeld(entry) && entry.participantIdentity) {
            this.enqueueSubscriptionWork(entry.publication.trackSid);
        }
    }

    private reconcileHeldEntries() {
        for (const entry of this.entriesByTrackSid.values()) {
            this.enqueueHeldEntry(entry);
        }
        return this.runSerialized(() => this.processSubscriptionQueue());
    }

    private async processSubscriptionQueue() {
        while (this.pendingSubscriptionWorkTrackSids.length) {
            const trackSid = this.pendingSubscriptionWorkTrackSids.shift()!;
            const entry = this.entriesByTrackSid.get(trackSid);
            if (!entry) {
                continue;
            }
            entry.isEnqueued = false;

            const { publication, participantIdentity } = entry;
            if (!participantIdentity) {
                continue;
            }

            // Validate publication identity. Note: `publication.track` is often undefined until we subscribe,
            // so we must not evict entries just because the track isn't attached yet.
            if (!publication.trackSid || publication.trackSid !== trackSid) {
                this.removeTrackSidEverywhere(trackSid);
                continue;
            }

            const shouldBeDisabled =
                this.videosPaused ||
                this.disableVideos ||
                this.participantsWithDisabledVideos.includes(participantIdentity);

            try {
                if (!publication.isSubscribed) {
                    publication.setSubscribed(true);
                    await wait(0);
                }

                const desiredEnabled = !shouldBeDisabled;
                if (publication.isEnabled !== desiredEnabled) {
                    publication.setEnabled(desiredEnabled);
                }

                const desiredQuality = this.isSpotlightIdentity(participantIdentity)
                    ? this.spotlightQuality
                    : this.participantQuality;

                if (!shouldBeDisabled && desiredQuality !== undefined && publication.videoQuality !== desiredQuality) {
                    publication.setVideoQuality(desiredQuality);
                }

                if (this.trackSidsFailingToUpdate.delete(trackSid)) {
                    meetingLogger.info('CameraTrackSubscriptionManager: publication recovered', {
                        trackSid,
                        participantIdentity,
                    });
                }
            } catch (error) {
                if (!this.trackSidsFailingToUpdate.has(trackSid)) {
                    this.trackSidsFailingToUpdate.add(trackSid);
                    this.reportError?.('CameraTrackSubscriptionManager: failed to update publication', {
                        context: { error, trackSid, participantIdentity },
                    });
                }
            }
        }
    }

    private maybeEvict() {
        if (this.entriesByTrackSid.size <= this.capacity) {
            return;
        }

        const toEvict: { trackSid: string; publication: RemoteTrackPublication }[] = [];
        let index = this.cacheOrderByRecencyTrackSids.length - 1;

        while (index >= 0 && this.entriesByTrackSid.size > this.capacity) {
            const trackSid = this.cacheOrderByRecencyTrackSids[index];
            const entry = this.entriesByTrackSid.get(trackSid);

            if (!entry) {
                this.cacheOrderByRecencyTrackSids.splice(index, 1);
                index = index - 1;
                continue;
            }

            if (isHeld(entry)) {
                index = index - 1;
                continue;
            }

            this.cacheOrderByRecencyTrackSids.splice(index, 1);

            if (entry.isEnqueued) {
                removeValueInPlace(this.pendingSubscriptionWorkTrackSids, trackSid);
            }

            this.entriesByTrackSid.delete(trackSid);
            toEvict.push({ trackSid, publication: entry.publication });

            index = index - 1;
        }

        if (toEvict.length > 0) {
            void this.runSerialized(() => {
                for (const { publication } of toEvict) {
                    try {
                        if (publication.isDesired) {
                            publication.setEnabled(false);
                            publication.setSubscribed(false);
                        }
                    } catch (error) {
                        meetingLogger.error('Error disabling publication', publication.trackSid, error);
                    }
                }
            });
        }
    }

    reconcileCameraTracks = () => {
        if (this.room.state !== ConnectionState.Connected) {
            return;
        }

        const pinnedCameraTrackPublications = Array.from(this.entriesByTrackSid.values()).filter(isHeld);

        const publicationsToSubscribe = pinnedCameraTrackPublications.filter(
            (publication) => !publication.publication.isSubscribed
        );

        if (publicationsToSubscribe.length > 0) {
            for (const publication of publicationsToSubscribe) {
                this.enqueueSubscriptionWork(publication.publication.trackSid);
            }

            this.processSubscriptionQueueWhenSettled();
        }

        void this.resetFrozenVideoTracks(pinnedCameraTrackPublications);
    };

    /**
     * Resets held tracks that should be playing but decoded no new frame since the previous reconcile tick,
     * e.g. when the SFU never resumed forwarding or the decoder is stuck waiting for a keyframe.
     */
    private async resetFrozenVideoTracks(entries: CacheEntry[]) {
        if (this.isCheckingFrozenTracks) {
            return;
        }

        if (this.videosPaused || this.disableVideos || this.pauseFrozenTrackResets || !isDocumentVisible()) {
            this.lastFramesDecodedByTrackSid.clear();
            this.checksWithoutFramesDecodedByTrackSid.clear();
            return;
        }

        this.isCheckingFrozenTracks = true;
        try {
            const checkedEntries = entries.filter(
                ({ publication, participantIdentity }) =>
                    participantIdentity &&
                    publication.isSubscribed &&
                    publication.isEnabled &&
                    !publication.isMuted &&
                    publication.track?.streamState !== Track.StreamState.Paused &&
                    !this.participantsWithDisabledVideos.includes(participantIdentity)
            );
            const checkedTrackSids = new Set(checkedEntries.map(({ publication }) => publication.trackSid));
            for (const trackSid of this.lastFramesDecodedByTrackSid.keys()) {
                if (!checkedTrackSids.has(trackSid)) {
                    this.lastFramesDecodedByTrackSid.delete(trackSid);
                }
            }
            for (const trackSid of this.checksWithoutFramesDecodedByTrackSid.keys()) {
                if (!checkedTrackSids.has(trackSid)) {
                    this.checksWithoutFramesDecodedByTrackSid.delete(trackSid);
                }
            }

            const stats = await Promise.all(checkedEntries.map(({ publication }) => readInboundRtp(publication)));

            checkedEntries.forEach(({ publication }, index) => {
                const framesDecoded = stats[index]?.framesDecoded;
                const trackSid = publication.trackSid;

                if (typeof framesDecoded !== 'number') {
                    this.lastFramesDecodedByTrackSid.delete(trackSid);
                    const checksWithoutFramesDecoded =
                        (this.checksWithoutFramesDecodedByTrackSid.get(trackSid) ?? 0) + 1;
                    if (checksWithoutFramesDecoded < CHECKS_WITHOUT_FRAMES_DECODED_BEFORE_RESET) {
                        this.checksWithoutFramesDecodedByTrackSid.set(trackSid, checksWithoutFramesDecoded);
                        return;
                    }
                    this.resetFrozenVideoTrack(publication);
                    return;
                }

                this.checksWithoutFramesDecodedByTrackSid.delete(trackSid);

                const previousFramesDecoded = this.lastFramesDecodedByTrackSid.get(trackSid);
                if (previousFramesDecoded !== framesDecoded) {
                    this.lastFramesDecodedByTrackSid.set(trackSid, framesDecoded);
                    if (previousFramesDecoded !== undefined && framesDecoded > previousFramesDecoded) {
                        this.frozenTrackResetsByTrackSid.delete(trackSid);
                    }
                    return;
                }

                this.resetFrozenVideoTrack(publication);
            });
        } finally {
            this.isCheckingFrozenTracks = false;
        }
    }

    private resetFrozenVideoTrack(publication: RemoteTrackPublication) {
        const trackSid = publication.trackSid;
        const resets = this.frozenTrackResetsByTrackSid.get(trackSid) ?? 0;
        if (resets >= MAX_FROZEN_TRACK_RESETS) {
            return;
        }

        this.frozenTrackResetsByTrackSid.set(trackSid, resets + 1);
        this.lastFramesDecodedByTrackSid.delete(trackSid);
        this.checksWithoutFramesDecodedByTrackSid.delete(trackSid);
        meetingLogger.warn('Resetting frozen camera track', trackSid);
        void this.resetQueueManagedVideoTrack(publication);
    }

    setupReconcileLoop = () => {
        this.reconcileInterval = setInterval(() => {
            this.reconcileCameraTracks();
        }, 5000);
    };

    cleanupReconcileLoop = () => {
        if (this.reconcileInterval) {
            clearInterval(this.reconcileInterval);
        }
    };

    /**
     * Pauses all currently subscribed video tracks.
     * Used when Safari is in background to save resources and bandwidth.
     * Uses setEnabled(false) rather than setSubscribed(false) to keep the RTCRtpReceiver
     * and its E2EE decryption transform alive, avoiding a renegotiation on resume that
     * would race with transform reattachment and cause a black screen.
     */
    async unsubscribeAllVideos() {
        this.videosPaused = true;

        await this.runSerialized(async () => {
            const subscribedPublications = Array.from(this.entriesByTrackSid.values()).filter(
                (entry) => entry.publication.isSubscribed
            );

            for (const entry of subscribedPublications) {
                try {
                    entry.publication.setEnabled(false);
                } catch (error) {
                    meetingLogger.error('Error pausing video', entry.publication.trackSid, error);
                }
            }
        });
    }

    /**
     * Resumes all video tracks that should be visible (pinned tracks).
     * Used when Safari returns to foreground to restore video display.
     * Uses setEnabled(true) to resume the existing subscription without renegotiation,
     * so E2EE decryption transforms are already in place when the SFU sends a fresh keyframe.
     */
    async resubscribeAllVideos() {
        this.videosPaused = false;

        if (this.room.state !== ConnectionState.Connected) {
            return;
        }

        await this.runSerialized(async () => {
            const pinnedCameraTrackPublications = Array.from(this.entriesByTrackSid.values()).filter(
                (entry) => isHeld(entry) && entry.publication.isSubscribed
            );

            for (const entry of pinnedCameraTrackPublications) {
                try {
                    entry.publication.setEnabled(true);
                } catch (error) {
                    meetingLogger.error('Error resuming video', entry.publication.trackSid, error);
                }
            }
        });

        await this.reconcileHeldEntries();
    }

    destroy() {
        this.cleanupReconcileLoop();
        this.processSubscriptionQueueWhenSettled.cancel();

        // Capture entries before clearing to avoid race conditions
        const entriesToCleanup = Array.from(this.entriesByTrackSid.values());

        // Clear state immediately to prevent new operations from being queued
        this.entriesByTrackSid.clear();
        this.cacheOrderByRecencyTrackSids = [];
        this.pendingSubscriptionWorkTrackSids = [];
        this.lastFramesDecodedByTrackSid.clear();
        this.checksWithoutFramesDecodedByTrackSid.clear();
        this.frozenTrackResetsByTrackSid.clear();
        this.disableVideos = false;
        this.participantsWithDisabledVideos = [];
        this.participantQuality = undefined;
        this.spotlightParticipantIdentities = new Set();
        this.videosPaused = false;

        // Run cleanup through serialization to ensure pending operations complete first
        void this.runSerialized(() => {
            for (const entry of entriesToCleanup) {
                try {
                    entry.publication.setEnabled(false);
                    entry.publication.setSubscribed(false);
                } catch (error) {
                    meetingLogger.error('Error disabling publication', entry.publication.trackSid, error);
                }
            }
        });
    }
}
