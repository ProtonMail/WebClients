import { useCallback, useRef } from 'react';

import { useRoomContext } from '@livekit/components-react';

import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectLocalParticipantIdentity } from '@proton/meet/store/slices/participants/participantsSlice';
import { selectLocalRecordingTime } from '@proton/meet/store/slices/recordingStatusSlice';

import { logRecordingStats } from '../../telemetry/meetingTelemetry';
import type {
    RecordingStats,
    RecordingStopReason,
    RecordingStopTelemetry,
    RecordingTelemetryOutcome,
} from '../../telemetry/types';
import type { RecordingCodec } from '../codec/types';

interface RecordingResult {
    outcome: RecordingTelemetryOutcome;
    stopReason?: RecordingStopReason;
    size?: number;
    stopTelemetry?: RecordingStopTelemetry;
    failureName?: string;
}

export const useRecordingTelemetry = (recordingCodec: RecordingCodec | null) => {
    const room = useRoomContext();
    const localIdentity = useMeetSelector(selectLocalParticipantIdentity);

    const localRecordingTime = useMeetSelector(selectLocalRecordingTime);
    const currentRecordingDuration = useRef(localRecordingTime);

    // Avoid re-rendering the component when the recording duration changes.
    currentRecordingDuration.current = localRecordingTime;
    const sendTelemetryRecordingStats = useCallback(
        ({ outcome, stopReason, size = 0, stopTelemetry, failureName }: RecordingResult) => {
            const recordingStats: RecordingStats = {
                ...stopTelemetry,
                roomId: room.name,
                meetingLinkName: room.name,
                identity: localIdentity,
                recordingDuration: currentRecordingDuration.current ?? 0,
                recordingSize: size,
                recordingExtension: recordingCodec?.extension ?? '',
                recordingMimeType: recordingCodec?.mimeType ?? '',
                recordingOutcome: outcome,
                recordingFailureName: failureName ?? null,
                recordingStopReason: stopReason ?? null,
            };

            logRecordingStats(recordingStats);
        },
        [localIdentity, recordingCodec, room.name]
    );

    return { sendTelemetryRecordingStats };
};
