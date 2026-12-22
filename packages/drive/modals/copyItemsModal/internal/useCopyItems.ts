import { c } from 'ttag';

import { handleSdkError } from '../../../legacy/errorHandling';
import { type BusDriverClient, BusDriverEventName, getBusDriver } from '../../../modules/busDriver';
import {
    type NodeType,
    NodeWithSameNameExistsValidationError,
    type ProtonDriveClient,
    ProtonDriveError,
} from '../../../sdk';
import { useCopiedItemsNotification } from './useCopiedItemsNotification';

interface Item {
    uid: string;
    name: string;
    type: NodeType;
}

/**
 * A ProtonDriveError message is meant for the user, so it is displayed as is.
 * Any other error is not, so it is reported and a generic message is shown instead.
 */
const getErrorMessage = (error: Error | unknown, extra: {}) => {
    if (error instanceof ProtonDriveError) {
        return error.message;
    }

    handleSdkError(error, { showNotification: false, extra });

    return c('Error').t`Something went wrong, please try again later`;
};

type Drive = Pick<ProtonDriveClient, 'copyNodes' | 'getAvailableName' | 'trashNodes'> & BusDriverClient;

export const useCopyItems = (drive: Drive) => {
    const { showCopiedItemsNotifications, showUndoCopyNotification } = useCopiedItemsNotification();

    const undoCopy = async (copies: Pick<Item, 'uid' | 'name'>[]) => {
        const itemsByUid = Object.fromEntries(copies.map((item) => [item.uid, item]));
        const uidsToDelete = Object.keys(itemsByUid);
        const deleted = [];
        const errors: { error: string }[] = [];

        try {
            for await (const result of drive.trashNodes(uidsToDelete)) {
                const { uid, ok } = result;
                if (ok) {
                    deleted.push({ uid, name: itemsByUid[uid].name });
                } else {
                    errors.push({ error: getErrorMessage(result.error, { uid, uidsToDelete }) });
                }
            }
        } catch (error) {
            handleSdkError(error, { showNotification: false, extra: { uidsToDelete, errors } });
        }

        showUndoCopyNotification(deleted, errors);
    };

    const copyItems = async (itemsToCopy: Item[], targetFolderUid: string, signal?: AbortSignal) => {
        const itemsByUid = Object.fromEntries(itemsToCopy.map((item) => [item.uid, item]));
        const copies: Record<string, { uid: string; name: string; parentUid: string }> = {};
        const errors: { error: string }[] = [];

        try {
            for await (const result of drive.copyNodes(itemsToCopy, targetFolderUid)) {
                if (result.ok) {
                    copies[result.newUid] = {
                        uid: result.newUid,
                        name: itemsByUid[result.uid].name,
                        parentUid: targetFolderUid,
                    };
                } else {
                    let error: unknown = result.error;
                    if (error instanceof NodeWithSameNameExistsValidationError) {
                        try {
                            // Try creating file with a different name in case of a conflict
                            const availableName = await drive.getAvailableName(
                                targetFolderUid,
                                itemsByUid[result.uid].name,
                                itemsByUid[result.uid].type
                            );
                            if (signal?.aborted) {
                                break;
                            }
                            const { done, value: retry } = await drive
                                .copyNodes([{ uid: result.uid, name: availableName }], targetFolderUid)
                                .next();
                            if (!done) {
                                error = retry.ok ? undefined : retry.error;
                                if (retry.ok) {
                                    copies[retry.newUid] = {
                                        uid: retry.newUid,
                                        name: availableName,
                                        parentUid: targetFolderUid,
                                    };
                                }
                            }
                        } catch (retryError) {
                            error = retryError;
                        }
                    }
                    if (error) {
                        errors.push({ error: getErrorMessage(error, { uid: result.uid, targetFolderUid }) });
                    }
                }

                if (signal?.aborted) {
                    break;
                }
            }
        } catch (error) {
            handleSdkError(error, {
                showNotification: false,
                extra: { itemsToCopy: itemsToCopy.map((item) => item.uid), targetFolderUid, errors },
            });
        }

        const copiesList = Object.values(copies);
        await getBusDriver().emit(
            {
                type: BusDriverEventName.CREATED_NODES,
                items: copiesList,
            },
            drive
        );
        const undoHandler = async () => {
            await undoCopy(copiesList);
        };
        showCopiedItemsNotifications(copiesList, errors, undoHandler);
    };

    return copyItems;
};
