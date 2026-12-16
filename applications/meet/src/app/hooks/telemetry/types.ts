import type { Track } from 'livekit-client';

export interface ParticipantQualityStats extends Record<string, unknown> {
    roomId: string;
    identity: string;
    meetingLinkName: string;
    type: Track.Source;
    trackSid: string;
    isLocal: boolean;
    // Which peer connection the candidate-pair fields describe. Both legs terminate at the SFU.
    pcRole?: 'publisher' | 'subscriber';
    participantCount?: number;
    // Whether this row tripped a quality threshold. Local rows are reported either way, so this is
    // what separates a degraded uplink from a healthy baseline sample.
    flagged?: boolean;

    websocketUrl?: string;

    codecMimeType?: string;
    codecSdpFmtpLine?: string;

    packetsReceived?: number;
    packetsLost?: number;
    packetsDiscarded?: number;

    // jitter (network + receiver delaying packets)
    jitter?: number;
    jitterBufferDelay?: number;
    jitterBufferEmittedCount?: number;

    // Video decode stats
    framesReceived?: number;
    framesDropped?: number;
    framesDecoded?: number;
    framesPerSecond?: number;
    frameWidth?: number;
    frameHeight?: number;
    freezeCount?: number;
    totalFreezesDuration?: number;
    pliCount?: number;
    nackCount?: number;
    totalDecodeTime?: number;
    decoderImplementation?: string;

    // Audio stats
    concealedSamples?: number;
    totalSamplesReceived?: number;
    totalAudioEnergy?: number;

    // Network
    availableIncomingBitrate?: number;
    availableOutgoingBitrate?: number;
    roundTripTime?: number;
    totalRoundTripTime?: number;
    responsesReceived?: number;

    // Video encode (local participant only)
    qualityLimitationReason?: string;
    qualityLimitationDurationCpu?: number;
    qualityLimitationDurationBandwidth?: number;
    encoderImplementation?: string;

    // Send side, summed across simulcast layers (local participant only)
    packetsSent?: number;
    retransmittedPacketsSent?: number;
    framesEncoded?: number;
    targetBitrate?: number;

    // The SFU's RTCP receiver report on our uplink — measures the user -> SFU leg
    remotePacketsLost?: number;
    remoteFractionLost?: number;
    remoteJitter?: number;
    remoteRoundTripTime?: number;

    // Capture side, separates a degraded camera/mic from a degraded uplink (local participant only)
    sourceFramesPerSecond?: number;
    sourceWidth?: number;
    sourceHeight?: number;
    sourceAudioLevel?: number;

    // ICE candidate info from the winning candidate-pair of this track's peer connection
    localCandidateType?: string;
    remoteCandidateType?: string;
    localCandidateProtocol?: string;
}

export interface JoinStats extends Record<string, unknown> {
    roomId: string;
    meetingLinkName: string;
    isReconnect: boolean;
    isInstantJoin: boolean;
    participantCount: number;

    websocketUrl?: string;

    // Per-phase durations (ms) — null means the phase did not complete
    tokenFetchMs: number | null;
    mlsSetupMs: number | null;
    livekitConnectMs: number | null;
    deviceInitMs: number | null;
    totalJoinMs: number | null;

    // Connection path
    stunFailed: boolean;
    turnFallback: boolean;
    connectionAttempts: number;

    // ICE candidate info from the winning candidate-pair
    localCandidateType?: string;
    remoteCandidateType?: string;
    localCandidateProtocol?: string;

    // navigator.connection hints — browser-dependent
    networkEffectiveType?: string;
    networkRtt?: number;
    networkDownlink?: number;
}

export interface RecordingStopTelemetry {
    recordingId: string;
    recordingBackend: 'webcodecs' | 'mediarecorder';
    recordingBytesBeforeStop: number;
    recordingBytesFlushedAtStop: number;
    recordingStallCount: number;
    recordingStallTotalMs: number;
    recordingStallLongestMs: number;
    recordingLongestStallCause: string | null;
}

export type RecordingTelemetryOutcome = 'ready' | 'empty' | 'failed' | 'start_failed';

export type RecordingStopReason =
    | 'user'
    | 'leave'
    | 'room_switch'
    | 'end_meeting'
    | 'meeting_expired'
    | 'unmounted'
    | 'storage_full'
    | 'write_error'
    | 'encoder_error'
    | 'runtime_error';

export interface RecordingStats extends Partial<RecordingStopTelemetry>, Record<string, unknown> {
    roomId: string;
    meetingLinkName: string;
    identity: string;
    recordingDuration: number;
    recordingSize: number;
    recordingExtension: string;
    recordingMimeType: string;
    recordingOutcome: RecordingTelemetryOutcome;
    recordingFailureName: string | null;
    recordingStopReason: RecordingStopReason | null;
}
