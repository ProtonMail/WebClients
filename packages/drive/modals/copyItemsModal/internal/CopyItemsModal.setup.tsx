import NotificationsChildren from '@proton/components/containers/notifications/Children';

import { useCopyItemsModal } from '..';
import type { FakeDriveClient } from '../../../modules/testing';
import { NodeType } from '../../../sdk';

const report = { uid: 'volume~docs.report', name: 'Report.pdf', type: NodeType.File };

export function CopyItemsModalHost({
    drive,
    itemsToCopy = [report],
}: {
    drive: FakeDriveClient;
    itemsToCopy?: (typeof report)[];
}) {
    const { copyModal, showCopyItemsModal } = useCopyItemsModal();
    return (
        <>
            <button onClick={() => showCopyItemsModal({ drive, itemsToCopy })}>Open</button>
            {copyModal}
            <NotificationsChildren />
        </>
    );
}
