import { useCallback, useRef } from 'react';

import { c, msgid } from 'ttag';

import { useModalTwoStatic } from '@proton/components/components/modalTwo/useModalTwo';
import { useFlag } from '@proton/unleash/useFlag';

import { withHoc } from '../../../internal/withHoc';
import { sendErrorReport } from '../../../legacy/errorHandling';
import { type MoveNodesItemMap, useMoveNodes } from '../../../modules/moveNodes';
import { getMissingUid, getNodeName, isMissingNode } from '../../../modules/nodes';
import type { ProtonDriveClient } from '../../../sdk';
import { FilePickerModal, ReportedPickError } from '../../drivePickerModal';
import { MoveItemsModalView, type MoveItemsModalViewProps } from './MoveItemsModalView';
import { resolveMoveScope } from './resolveMoveScope';
import type { MoveItemsModalInnerProps } from './useMoveItemsModalState';
import { type UseMoveItemsModalStateProps, useMoveItemsModalState } from './useMoveItemsModalState';

const MoveItemsModal = withHoc<UseMoveItemsModalStateProps, MoveItemsModalViewProps>(
    useMoveItemsModalState,
    MoveItemsModalView
);

/** The names and folders of the items, for the notifications and the undo of the move. */
const getMoveItemMap = async (
    drive: Pick<ProtonDriveClient, 'iterateNodes'>,
    nodeUids: string[],
    signal: AbortSignal
) => {
    const itemMap: MoveNodesItemMap = {};
    for await (const maybeMissingNode of drive.iterateNodes(nodeUids, signal)) {
        if (isMissingNode(maybeMissingNode)) {
            // Deleted while the picker was open: Drive refuses to move it, and the notification says so.
            const missingUid = getMissingUid(maybeMissingNode);
            sendErrorReport(new Error('Missing node while moving items'));
            itemMap[missingUid] = { name: 'Missing', parentUid: 'synthetic-missing-parent-uid' };
            continue;
        }
        itemMap[maybeMissingNode.uid] = {
            name: getNodeName(maybeMissingNode),
            parentUid: maybeMissingNode.parentUid ?? '',
        };
    }
    return itemMap;
};

type PickerMoveProps = UseMoveItemsModalStateProps & { isLatestSession: () => boolean };

const PickerMove = ({ drive, nodeUids, onMoved, isLatestSession, ...modal }: PickerMoveProps) => {
    const { moveNodes } = useMoveNodes(drive);
    const resolveScope = useCallback(
        (myFilesUid: string, signal: AbortSignal) => resolveMoveScope(drive, nodeUids, myFilesUid, signal),
        [drive, nodeUids]
    );
    const onPick = async (targetFolderUid: string, signal: AbortSignal) => {
        const items = await getMoveItemMap(drive, nodeUids, signal);
        if (signal.aborted) {
            return;
        }
        // `moveNodes` shows its own error.
        const result = await moveNodes(items, targetFolderUid, signal).catch(() => {
            throw new ReportedPickError();
        });
        try {
            onMoved?.(result);
        } catch (error) {
            sendErrorReport(error);
        }
        // The host may stop rendering the picker once the items leave its folder. The picker then can't close itself,
        // nor play the exit animation that calls `onExit`, and would come back with the next item.
        if (signal.aborted && isLatestSession()) {
            modal.onClose();
            modal.onExit();
        }
    };
    const count = nodeUids.length;
    return (
        <FilePickerModal
            {...modal}
            drive={drive}
            mode="folder"
            title={c('Title').ngettext(msgid`Move ${count} item`, `Move ${count} items`, count)}
            submitLabel={c('Action').t`Move here`}
            excludedUids={nodeUids}
            resolveScope={resolveScope}
            allowDeviceRoot
            onPick={({ uid }, { signal }) => onPick(uid, signal)}
        />
    );
};

// Choose once per opening so a flag refresh cannot interrupt an ongoing operation.
const MoveModal = ({
    pickerEnabled,
    session,
    isLatestSession,
    ...props
}: PickerMoveProps & { pickerEnabled: boolean; session: number }) =>
    pickerEnabled ? (
        <PickerMove key={session} isLatestSession={isLatestSession} {...props} />
    ) : (
        <MoveItemsModal {...props} />
    );

export const useMoveItemsModal = () => {
    const session = useRef(0);
    const pickerEnabled = useFlag('DriveWebMoveCopyModal');

    const [moveItemsModal, showMoveToFolderModal] = useModalTwoStatic(MoveModal);

    const showMoveItemsModal = ({ nodeUids, ...rest }: MoveItemsModalInnerProps) => {
        if (!nodeUids.length) {
            sendErrorReport(new Error('showMoveItemsModal called with no items selected'));
            return;
        }

        const id = ++session.current;
        void showMoveToFolderModal({
            nodeUids,
            ...rest,
            pickerEnabled,
            session: id,
            isLatestSession: () => session.current === id,
        });
    };

    return { moveItemsModal, showMoveItemsModal };
};
