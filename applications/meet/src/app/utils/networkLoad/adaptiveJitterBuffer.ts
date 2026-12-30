import type { RemoteTrackPublication, Room } from 'livekit-client';
import { Track } from 'livekit-client';

import { isDocumentVisible } from '@proton/shared/lib/helpers/dom';

import { readInboundRtp } from '../e2eeRecovery/inboundRtpStats';
import type { InboundRtpStats } from '../e2eeRecovery/types';

// null is the browser's own target. Audio is left alone: each track has its own stream, so the video drifts
// behind it by up to the target, and LiveKit only needs sync_streams above a 200 ms playout delay. sync_streams
// turns off transceiver reuse, which our frequent subscription changes rely on.
export const JITTER_BUFFER_TARGETS_MS = [null, 100, 200] as const;

export const ADAPTIVE_JITTER_BUFFER_TICK_MS = 2000;
// Lowering the target speeds playout up, which shows as a skip
export const LOWER_AFTER_MS = 30_000;

// A loaded machine on a good link reports 25 to 31 ms: a lower bar keeps the target raised for no reason
const HIGH_JITTER_MS = 40;
const HIGH_LOSS_RATE = 0.03;
// A small tile sends about 55 packets per tick, where 2 lost ones already read as 3.6% loss
const MIN_PACKETS_FOR_LOSS = 100;

export interface ReceiverSample {
    jitterMs: number;
    lossRate: number;
    freezes: number;
}

export interface JitterBufferState {
    level: number;
    calmSince: number;
    lastSampleFroze: boolean;
}

const createJitterBufferState = (now: number): JitterBufferState => ({
    level: 0,
    calmSince: now,
    lastSampleFroze: false,
});

// A single freeze also comes from a layer switch or a keyframe wait on a good network: only a freeze in two
// samples in a row counts, while jitter and loss count at once
const isRoughSample = (state: JitterBufferState, { jitterMs, lossRate, freezes }: ReceiverSample) =>
    jitterMs > HIGH_JITTER_MS || lossRate > HIGH_LOSS_RATE || (freezes > 0 && state.lastSampleFroze);

export const stepJitterBuffer = (state: JitterBufferState, sample: ReceiverSample, now: number): JitterBufferState => {
    const maxLevel = JITTER_BUFFER_TARGETS_MS.length - 1;
    const lastSampleFroze = sample.freezes > 0;
    if (isRoughSample(state, sample)) {
        return { level: Math.min(state.level + 1, maxLevel), calmSince: now, lastSampleFroze };
    }
    if (state.level > 0 && now - state.calmSince >= LOWER_AFTER_MS) {
        return { level: state.level - 1, calmSince: now, lastSampleFroze };
    }
    return { ...state, lastSampleFroze };
};

interface ReceiverCounters {
    packetsLost: number;
    packetsReceived: number;
    freezeCount: number;
}

const readCounters = (stats: InboundRtpStats): ReceiverCounters => ({
    packetsLost: stats.packetsLost ?? 0,
    packetsReceived: stats.packetsReceived ?? 0,
    freezeCount: stats.freezeCount ?? 0,
});

export const toReceiverSample = (stats: InboundRtpStats, previous: ReceiverCounters): ReceiverSample => {
    const current = readCounters(stats);
    const lost = Math.max(0, current.packetsLost - previous.packetsLost);
    const received = Math.max(0, current.packetsReceived - previous.packetsReceived);
    return {
        jitterMs: (stats.jitter ?? 0) * 1000,
        lossRate: lost + received >= MIN_PACKETS_FOR_LOSS ? lost / (lost + received) : 0,
        freezes: Math.max(0, current.freezeCount - previous.freezeCount),
    };
};

export const supportsJitterBufferTarget = () =>
    typeof RTCRtpReceiver !== 'undefined' && 'jitterBufferTarget' in RTCRtpReceiver.prototype;

interface ReceiverEntry {
    receiver: RTCRtpReceiver;
    counters: ReceiverCounters;
    state: JitterBufferState;
}

const getRemoteVideoPublications = (room: Room) =>
    [...room.remoteParticipants.values()].flatMap((participant) =>
        [...participant.trackPublications.values()].filter(
            (publication): publication is RemoteTrackPublication =>
                publication.kind === Track.Kind.Video && !!publication.track?.receiver
        )
    );

export const createAdaptiveJitterBuffer = (room: Room) => {
    const entriesByTrackSid = new Map<string, ReceiverEntry>();
    let isTicking = false;
    let isStopped = false;
    let wasHidden = false;

    const forget = ({ receiver, state }: ReceiverEntry) => {
        if (state.level > 0) {
            receiver.jitterBufferTarget = null;
        }
    };

    const tick = async () => {
        if (isTicking) {
            return;
        }
        // Videos pause while the page is hidden, and the first frame after the pause counts as a freeze
        if (!isDocumentVisible()) {
            wasHidden = true;
            return;
        }
        const isBackFromHidden = wasHidden;
        wasHidden = false;
        isTicking = true;
        try {
            const now = Date.now();
            const publications = getRemoteVideoPublications(room);
            const liveTrackSids = new Set(publications.map(({ trackSid }) => trackSid));
            for (const [trackSid, entry] of entriesByTrackSid) {
                if (!liveTrackSids.has(trackSid)) {
                    forget(entry);
                    entriesByTrackSid.delete(trackSid);
                }
            }

            const stats = await Promise.all(publications.map((publication) => readInboundRtp(publication)));
            if (isStopped) {
                return;
            }

            publications.forEach((publication, index) => {
                const receiver = publication.track?.receiver;
                const receiverStats = stats[index];
                if (!receiver || !receiverStats) {
                    return;
                }

                const entry = entriesByTrackSid.get(publication.trackSid);
                if (!entry || entry.receiver !== receiver) {
                    if (entry) {
                        forget(entry);
                    }
                    // A reused transceiver can hand over a receiver a former track left raised
                    receiver.jitterBufferTarget = null;
                    entriesByTrackSid.set(publication.trackSid, {
                        receiver,
                        counters: readCounters(receiverStats),
                        state: createJitterBufferState(now),
                    });
                    return;
                }
                if (isBackFromHidden) {
                    entry.counters = readCounters(receiverStats);
                    entry.state = { ...entry.state, calmSince: now, lastSampleFroze: false };
                    return;
                }

                const next = stepJitterBuffer(entry.state, toReceiverSample(receiverStats, entry.counters), now);
                if (next.level !== entry.state.level) {
                    receiver.jitterBufferTarget = JITTER_BUFFER_TARGETS_MS[next.level];
                }
                entry.state = next;
                entry.counters = readCounters(receiverStats);
            });
        } finally {
            isTicking = false;
        }
    };

    const interval = setInterval(() => {
        void tick();
    }, ADAPTIVE_JITTER_BUFFER_TICK_MS);

    return {
        stop() {
            isStopped = true;
            clearInterval(interval);
            entriesByTrackSid.forEach(forget);
            entriesByTrackSid.clear();
        },
    };
};
