import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { handleSdkError } from '../../../legacy/errorHandling';
import { getNodeEffectiveRoleFromHierarchy } from '../../../modules/nodes';
import { MemberRole, type NodeEntity, type ProtonDriveClient } from '../../../sdk';

type SelectedItemsConfig = {
    nodeUid: string;
    parentNodeUid: string | undefined;
};

// Hook to check if some items can be moved into a target folder.
export const useMoveEligibility = (
    selectedItemConfigs: SelectedItemsConfig[],
    targetFolderUid: string | undefined,
    drive: Pick<ProtonDriveClient, 'getNodeHierarchy'>
) => {
    const [isInvalidMove, setIsInvalidMove] = useState(true);
    const [invalidMoveMessage, setInvalidMoveMessage] = useState<string | undefined>();

    useEffect(() => {
        const fn = async () => {
            if (!targetFolderUid) {
                setIsInvalidMove(true);
                setInvalidMoveMessage(c('Info').t`Select a destination folder`);
                return;
            }

            // Check: Moving item to the same location is no-op and invalid.
            const isMovingInSameFolder = selectedItemConfigs.some((item) => item.parentNodeUid === targetFolderUid);
            if (isMovingInSameFolder) {
                setIsInvalidMove(true);
                setInvalidMoveMessage(c('Info').t`Already in this folder`);
                return;
            }

            // Check: Can't move a folder into itself.
            let hierarchy: NodeEntity[];
            try {
                hierarchy = await drive.getNodeHierarchy(targetFolderUid);
            } catch (e) {
                handleSdkError(e, { showNotification: false });
                return;
            }
            const ancestryNodeUids = hierarchy.map((node) => node.uid);
            const selectedItemUids = selectedItemConfigs.map((config) => config.nodeUid);
            const isMovingIntoDescendant = ancestryNodeUids.some((ancestorUid) =>
                selectedItemUids.includes(ancestorUid)
            );

            if (isMovingIntoDescendant) {
                setIsInvalidMove(true);
                setInvalidMoveMessage(c('Info').t`Can't move a folder into itself`);
                return;
            }

            const isReadOnly = getNodeEffectiveRoleFromHierarchy(hierarchy) === MemberRole.Viewer;
            if (isReadOnly) {
                setIsInvalidMove(true);
                setInvalidMoveMessage(c('Info').t`Can't write into folder`);
                return;
            }

            // Everything's good, this is a valid move target.
            setIsInvalidMove(false);
            setInvalidMoveMessage(undefined);
        };
        void fn();
    }, [selectedItemConfigs, targetFolderUid, drive]);

    return { isInvalidMove, invalidMoveMessage };
};
