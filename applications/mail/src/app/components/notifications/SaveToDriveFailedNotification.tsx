import { c } from 'ttag';

import type { CustomNotificationProps } from '@proton/app-context/notifications/interfaces';
import NotificationButton from '@proton/components/containers/notifications/NotificationButton';
import { DRIVE_APP_NAME } from '@proton/shared/lib/constants';

import { getShownFileName } from './saveToDriveFileName';

interface Props extends CustomNotificationProps {
    fileName?: string;
    sentence: string;
    onRetry: () => void;
}

const SaveToDriveFailedNotification = ({ fileName, sentence, onRetry, onClose }: Props) => {
    const shownFileName = getShownFileName(fileName);

    const handleRetry = () => {
        onClose?.();
        onRetry();
    };

    // The trailing spaces keep the title, sentence and button apart when screen readers announce the text
    return (
        <>
            <span className="flex flex-column flex-nowrap">
                <span className="text-bold">
                    {shownFileName
                        ? c('Error').t`Couldn't save “${shownFileName}” to ${DRIVE_APP_NAME}`
                        : c('Error').t`Couldn't save to ${DRIVE_APP_NAME}`}{' '}
                </span>
                <span>{sentence} </span>
            </span>
            <NotificationButton onClick={handleRetry}>{c('Action').t`Try again`}</NotificationButton>
        </>
    );
};

export default SaveToDriveFailedNotification;
