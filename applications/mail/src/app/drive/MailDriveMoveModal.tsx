import { useEffect } from 'react';

import { useMoveItemsModal } from '@proton/drive/public/moveItemsModal';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import { useHandler } from '@proton/hooks/useHandler';

import type { ShowDriveMoveModal } from './MailDriveProvider';

interface MailDriveMoveModalProps {
    drive: ProtonDriveClient;
    onReady: (show: ShowDriveMoveModal | undefined) => void;
}

/** Imports Drive's Move dialog, so like `DriveStarter` it's only ever loaded lazily. Hands its opener to `onReady`. */
const MailDriveMoveModal = ({ drive, onReady }: MailDriveMoveModalProps) => {
    const { moveItemsModal, showMoveItemsModal } = useMoveItemsModal();

    // Drive's opener is a new function on every render, so handing it out as it is would re-render the provider forever.
    const showDriveMoveModal = useHandler((nodeUid: string) => {
        showMoveItemsModal({ drive, nodeUids: [nodeUid] });
    });

    useEffect(() => {
        onReady(showDriveMoveModal);
        return () => {
            onReady(undefined);
        };
    }, [onReady, showDriveMoveModal]);

    return moveItemsModal;
};

export default MailDriveMoveModal;
