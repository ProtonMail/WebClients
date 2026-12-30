import type { LocalParticipant, Room } from 'livekit-client';
import { Track } from 'livekit-client';

import { collectReceiverStats } from '../e2eeRecovery/inboundRtpStats';
import type { LoadLevel, LoadStepperTimings } from '../loadShedding/loadStepper';

export const DOWNLINK_TIMINGS: LoadStepperTimings = {
    firstDropAfterMs: 10_000,
    dropAfterMs: 10_000,
    revertAfterMs: 30_000,
};

// Reverting republishes the camera, which blanks it for everyone
export const UPLINK_TIMINGS: LoadStepperTimings = {
    firstDropAfterMs: 20_000,
    dropAfterMs: 20_000,
    revertAfterMs: 60_000,
};

const CRITICAL_LOSS_RATE = 0.05;
const SERIOUS_LOSS_RATE = 0.02;
const MIN_PACKETS_PER_WINDOW = 50;

export const CONSTRAINED_UPLINK_BITRATE = 300_000;

export const getDownlinkLevel = ({ lost, received }: { lost: number; received: number }): LoadLevel => {
    const total = lost + received;
    if (total < MIN_PACKETS_PER_WINDOW) {
        return 'serious';
    }
    const lossRate = lost / total;
    if (lossRate >= CRITICAL_LOSS_RATE) {
        return 'critical';
    }
    return lossRate >= SERIOUS_LOSS_RATE ? 'serious' : 'relieved';
};

interface PacketCounts {
    lost: number;
    received: number;
}

export const createDownlinkLossSignal = (room: Room) => {
    let previousByTrackSid = new Map<string, PacketCounts>();
    let level: LoadLevel = 'serious';
    let isRefreshing = false;

    return {
        level: () => level,
        async refresh() {
            if (isRefreshing) {
                return;
            }
            isRefreshing = true;
            try {
                const ticks = await collectReceiverStats(room);
                const currentByTrackSid = new Map<string, PacketCounts>();
                const window: PacketCounts = { lost: 0, received: 0 };

                for (const { publication, stats } of ticks) {
                    if (typeof stats?.packetsReceived !== 'number' || typeof stats.packetsLost !== 'number') {
                        continue;
                    }
                    const current = { lost: stats.packetsLost, received: stats.packetsReceived };
                    currentByTrackSid.set(publication.trackSid, current);

                    const previous = previousByTrackSid.get(publication.trackSid);
                    // A resubscribe starts the counters over
                    if (!previous || current.received < previous.received) {
                        continue;
                    }
                    window.lost += Math.max(0, current.lost - previous.lost);
                    window.received += current.received - previous.received;
                }

                previousByTrackSid = currentByTrackSid;
                level = getDownlinkLevel(window);
            } finally {
                isRefreshing = false;
            }
        },
    };
};

export interface CameraLayerStats {
    framesPerSecond?: number;
    qualityLimitationReason?: string;
    targetBitrate?: number;
}

export const getUplinkLevel = (layers: CameraLayerStats[]): LoadLevel => {
    const activeLayers = layers.filter((layer) => (layer.framesPerSecond ?? 0) > 0);
    if (!activeLayers.some((layer) => layer.qualityLimitationReason === 'bandwidth')) {
        return 'relieved';
    }
    const targetBitrate = activeLayers.reduce((sum, layer) => sum + (layer.targetBitrate ?? 0), 0);
    // The browser already sheds the top layer on its own, only a starved uplink calls for more
    return targetBitrate < CONSTRAINED_UPLINK_BITRATE ? 'critical' : 'serious';
};

export const createUplinkBandwidthSignal = (localParticipant: LocalParticipant) => {
    let level: LoadLevel = 'relieved';
    let isRefreshing = false;

    return {
        level: () => level,
        async refresh() {
            if (isRefreshing) {
                return;
            }
            isRefreshing = true;
            try {
                const track = localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack;
                if (!track || track.isMuted) {
                    level = 'relieved';
                    return;
                }
                level = getUplinkLevel(await track.getSenderStats());
            } catch {
                level = 'serious';
            } finally {
                isRefreshing = false;
            }
        },
    };
};
