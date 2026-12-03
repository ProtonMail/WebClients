import { clearPersistedCustomBackgroundId } from '@proton/meet/utils/customBackgroundStorage';
import { getBackgroundNamespace } from '@proton/meet/utils/customBackgrounds';
import { getPersistedGuestBackgroundId } from '@proton/meet/utils/guestBackgroundIdentity';
import { getPersistedSessions } from '@proton/shared/lib/authentication/persistedSessionStorage';
import { removeItem } from '@proton/shared/lib/helpers/storage';
import isTruthy from '@proton/utils/isTruthy';

import { getChatFilesFolderUidStorageKey } from '../chatAttachments/chatFilesFolderStorageKey';
import { pruneOrphanBackgroundNamespaces, purgeBackgroundNamespace } from './cache/backgroundCache';
import { getBackgroundsFolderUidStorageKey } from './constants';

/** Drops one user's records on logout, mirroring Redux persist's `deleteStore(persistedSession.UserID)`. */
export const purgeUserBackgrounds = async (userId: string): Promise<void> => {
    removeItem(getChatFilesFolderUidStorageKey(userId));

    const namespace = getBackgroundNamespace({ isGuest: false, userId });

    if (!namespace) {
        return;
    }

    clearPersistedCustomBackgroundId(namespace);
    removeItem(getBackgroundsFolderUidStorageKey(namespace));
    await purgeBackgroundNamespace(namespace);
};

/**
 * Catches sessions removed while Meet was closed, so their logout listener never ran, and every guest
 * session but this tab's own, which is the only one whose records are still readable.
 */
export const pruneOrphanBackgroundCaches = async (): Promise<void> => {
    const liveNamespaces = [
        ...getPersistedSessions().map(({ UserID }) => getBackgroundNamespace({ isGuest: false, userId: UserID })),
        getBackgroundNamespace({ isGuest: true, guestId: getPersistedGuestBackgroundId() }),
    ].filter(isTruthy);

    await pruneOrphanBackgroundNamespaces(liveNamespaces);
};
