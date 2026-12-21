import { useCallback, useEffect, useState } from 'react';
import { useHistory } from 'react-router-dom';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import Table from '@proton/components/components/table/Table';
import TableBody from '@proton/components/components/table/TableBody';
import TableHeader from '@proton/components/components/table/TableHeader';
import TableRow from '@proton/components/components/table/TableRow';
import { IcArrowDownLine } from '@proton/icons/icons/IcArrowDownLine';
import { IcArrowLeft } from '@proton/icons/icons/IcArrowLeft';
import { IcMeetTrash } from '@proton/icons/icons/IcMeetTrash';
import { IcTrash } from '@proton/icons/icons/IcTrash';
import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import {
    type OpfsRecording,
    getRecordingKey,
    selectRecordings,
    setRecordings,
} from '@proton/meet/store/slices/recordingsSlice';
import { selectUserId } from '@proton/meet/store/slices/userSlice';
import { getRecordingSizeBucket } from '@proton/meet/telemetry/buckets';
import { TelemetryMeetDashboardEvents, sendMeetDashboardEvent } from '@proton/meet/telemetry/meetTelemetry';
import { formatIntlInTimeZone, getDeviceTimeZone } from '@proton/shared/lib/date/zonedTime';
import { isElectronApp } from '@proton/shared/lib/helpers/desktop';
import { shortHumanSize } from '@proton/shared/lib/helpers/humanSize';
import { useFlag } from '@proton/unleash/useFlag';

import { ConfirmationModal } from '../../components/ConfirmationModal/ConfirmationModal';
import { IconBadge } from '../../components/ConfirmationModal/IconBadge';
import { PageHeader } from '../../components/PageHeader/PageHeader';
import { useRecordingDownload } from '../../hooks/useMeetingRecorder/hooks/useRecordingDownload';
import {
    deleteOpfsRecording,
    isDownloadAborted,
    listAllOpfsRecordings,
    listOpfsRecordings,
} from '../../hooks/useMeetingRecorder/recordingStorage/recordingFiles';
import { useSendOnce } from '../../telemetry/useSendOnce';

const formatDate = (timestamp: number) =>
    formatIntlInTimeZone(timestamp, getDeviceTimeZone(), { dateStyle: 'medium', timeStyle: 'short' });

export const ManageRecordingsContainer = () => {
    const dispatch = useMeetDispatch();
    const { downloadRecording, isRecordingSaving } = useRecordingDownload();

    const { createNotification } = useNotifications();
    const { reportMeetError } = useMeetErrorReporting();
    const history = useHistory();

    const userId = useMeetSelector(selectUserId);

    const showAllRecordings = useFlag('MeetRecordingShowAllRecordings');

    const recordings = useMeetSelector(selectRecordings);
    const [recordingToDelete, setRecordingToDelete] = useState<OpfsRecording | null>(null);
    const [loading, setLoading] = useState(true);
    const [deleting, setDeleting] = useState(false);

    const refresh = useCallback(async () => {
        setLoading(true);
        dispatch(setRecordings(showAllRecordings ? await listAllOpfsRecordings() : await listOpfsRecordings(userId)));
        setLoading(false);
    }, [dispatch, showAllRecordings, userId]);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    useSendOnce(() => sendMeetDashboardEvent(TelemetryMeetDashboardEvents.recordings_page_viewed));

    const handleDownload = async (recording: OpfsRecording) => {
        try {
            await downloadRecording(recording);
        } catch (error) {
            if (isDownloadAborted(error)) {
                return;
            }
            reportMeetError('MeetingRecording Error: Failed to download recording', {
                context: {
                    error: error instanceof Error ? error.message : String(error),
                    name: error instanceof Error ? error.name : 'UnknownError',
                },
            });
            createNotification({ type: 'error', text: c('Error').t`Download failed. Try again.` });
        }
    };

    const handleConfirmDelete = async () => {
        if (!recordingToDelete) {
            return;
        }
        setDeleting(true);
        try {
            await deleteOpfsRecording(recordingToDelete);
            sendMeetDashboardEvent(TelemetryMeetDashboardEvents.recording_deleted, {
                sizeBucket: getRecordingSizeBucket(recordingToDelete.size),
            });
            createNotification({ type: 'success', text: c('Info').t`Recording deleted` });
            setRecordingToDelete(null);
            await refresh();
        } catch {
            createNotification({ type: 'error', text: c('Error').t`Recording not deleted. Try again.` });
        } finally {
            setDeleting(false);
        }
    };

    const renderDownloadButton = (recording: OpfsRecording) => {
        const isSaving = isRecordingSaving(recording);

        return (
            <Button
                size="small"
                shape="ghost"
                icon
                onClick={() => {
                    if (!isSaving) {
                        void handleDownload(recording);
                    }
                }}
                aria-disabled={isSaving}
                title={c('Action').t`Download`}
            >
                {isSaving ? (
                    <>
                        <span className="sr-only">{c('Action').t`Download`}</span>
                        <CircleLoader size="small" />
                    </>
                ) : (
                    <IcArrowDownLine alt={c('Action').t`Download`} />
                )}
            </Button>
        );
    };

    const renderContent = () => {
        if (loading) {
            return (
                <output className="flex justify-center py-7">
                    <CircleLoader size="medium" className="color-primary" aria-hidden="true" />
                    <span className="sr-only">{c('Info').t`Loading recordings…`}</span>
                </output>
            );
        }

        if (recordings.length === 0) {
            return (
                <div className="border rounded p-7 text-center color-weak">{c('Info')
                    .t`No recordings found on this device.`}</div>
            );
        }

        return (
            <Table responsive="cards" hasActions>
                <TableHeader
                    cells={[
                        c('Table header').t`Name`,
                        c('Table header').t`Date`,
                        c('Table header').t`Size`,
                        <span className="sr-only">{c('Table header').t`Actions`}</span>,
                    ]}
                />
                <TableBody>
                    {recordings.map((recording) => (
                        <TableRow
                            key={getRecordingKey(recording)}
                            labels={[
                                c('Table header').t`Name`,
                                c('Table header').t`Date`,
                                c('Table header').t`Size`,
                                '',
                            ]}
                            cells={[
                                <span className="text-ellipsis" title={recording.name}>
                                    {recording.name}
                                </span>,
                                formatDate(recording.createdAt),
                                shortHumanSize(recording.size),
                                <div className="flex flex-nowrap gap-2 justify-end">
                                    {renderDownloadButton(recording)}
                                    <Button
                                        size="small"
                                        shape="ghost"
                                        color="danger"
                                        icon
                                        onClick={() => setRecordingToDelete(recording)}
                                        title={c('Action').t`Delete`}
                                    >
                                        <IcTrash alt={c('Action').t`Delete`} />
                                    </Button>
                                </div>,
                            ]}
                        />
                    ))}
                </TableBody>
            </Table>
        );
    };

    return (
        <div className="overflow-y-auto h-full flex flex-column flex-nowrap relative">
            <div className="meet-container-padding-x w-full shrink-0">
                <PageHeader showAppSwitcher={!isElectronApp} />
            </div>
            <main
                id="main-content"
                tabIndex={-1}
                className="p-7 max-w-custom mx-auto w-full outline-none"
                style={{ '--max-w-custom': '60rem' }}
            >
                <Button
                    shape="ghost"
                    className="flex items-center gap-2 mb-4"
                    onClick={() => history.push('/dashboard')}
                >
                    <IcArrowLeft />
                    {c('Action').t`Back`}
                </Button>
                <h1 className="text-bold text-2xl mb-1">{c('Title').t`Recordings`}</h1>
                <p className="color-weak mb-6">{c('Info')
                    .t`Recordings are stored locally in your browser. Download any you want to keep, they are automatically deleted after 30 days.`}</p>

                {renderContent()}

                {recordingToDelete && (
                    <ConfirmationModal
                        icon={<IconBadge color="red" Icon={IcMeetTrash} />}
                        title={c('Title').t`Delete recording?`}
                        message={c('Info')
                            .t`This recording will be permanently deleted from this device. This action cannot be undone.`}
                        primaryText={c('Action').t`Delete`}
                        primaryButtonClass="danger"
                        primaryLoading={deleting}
                        onPrimaryAction={handleConfirmDelete}
                        secondaryText={c('Action').t`Cancel`}
                        onSecondaryAction={() => setRecordingToDelete(null)}
                        onClose={() => setRecordingToDelete(null)}
                    />
                )}
            </main>
        </div>
    );
};
