import { useEffect, useRef } from 'react';

import { c } from 'ttag';

import { AnnouncementPriority } from '@proton/components/components/liveAnnouncer/types';
import { useAnnounce } from '@proton/components/components/liveAnnouncer/useAnnounce';
import { IcMeetCheck } from '@proton/icons/icons/IcMeetCheck';
import { IcMeetExclamationCircle } from '@proton/icons/icons/IcMeetExclamationCircle';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { clearRecording, selectRecording, selectRecordingStatus } from '@proton/meet/store/slices/recordingsSlice';
import { getRecordingDurationBucket } from '@proton/meet/telemetry/buckets';
import { TelemetryMeetActionsEvents, sendMeetActionsEvent } from '@proton/meet/telemetry/meetTelemetry';

import { useLastRecordingDownload } from '../../../hooks/useMeetingRecorder/hooks/useLastRecordingDownload';
import { ConfirmationModal } from '../../ConfirmationModal/ConfirmationModal';
import { IconBadge } from '../../ConfirmationModal/IconBadge';
import { announcementMessages } from '../../MeetingAnnouncer/messages';
import { RecordingProcessingModal } from './RecordingProcessingModal';

export const RecordingDownloadModal = () => {
    const dispatch = useMeetDispatch();
    const status = useMeetSelector(selectRecordingStatus);
    const { downloadLastRecording, isSavingRecording } = useLastRecordingDownload();
    const announce = useAnnounce();
    const recording = useMeetSelector(selectRecording);
    const recordingReadyAtRef = useRef(0);

    useEffect(() => {
        recordingReadyAtRef.current = Date.now();
    }, [recording]);

    if (status === null) {
        return null;
    }

    const close = () => dispatch(clearRecording());

    if (status === 'error') {
        return (
            <ConfirmationModal
                icon={<IconBadge color="red" Icon={IcMeetExclamationCircle} />}
                title={c('Error').t`Couldn’t prepare the recording`}
                message={c('Error').t`Something went wrong while saving it.`}
                primaryText={c('Action').t`Close`}
                onPrimaryAction={close}
                onClose={close}
            />
        );
    }

    if (status === 'processing') {
        return <RecordingProcessingModal />;
    }

    const sendPromptAnswered = (action: 'download' | 'dismiss') => {
        if (recording) {
            sendMeetActionsEvent(TelemetryMeetActionsEvents.recording_download_prompt_answered, {
                action,
                recordingDurationBucket: getRecordingDurationBucket(recordingReadyAtRef.current - recording.createdAt),
            });
        }
    };

    const dismiss = () => {
        sendPromptAnswered('dismiss');
        close();
    };

    const handleDownload = async () => {
        sendPromptAnswered('download');
        try {
            await downloadLastRecording();
            announce(announcementMessages.recordingSaved(), {
                dedupeKey: 'recording-saved',
                priority: AnnouncementPriority.High,
            });
            close();
        } catch {
            // Cancelled or failed, keep the modal open so the user can retry.
        }
    };

    return (
        <ConfirmationModal
            icon={<IconBadge color="green" Icon={IcMeetCheck} />}
            title={c('Title').t`Your recording is ready`}
            primaryText={c('Action').t`Download`}
            onPrimaryAction={handleDownload}
            primaryLoading={isSavingRecording}
            secondaryText={c('Action').t`Close`}
            onSecondaryAction={dismiss}
            onClose={dismiss}
        />
    );
};
