import { deletePassDB, getPassDBUserID, getPassDBs } from 'proton-pass-web/lib/database';

import { getBiometricsStorageKey } from '@proton/pass/lib/auth/lock/biometrics/utils';
import type { EncryptedAuthSession } from '@proton/pass/lib/auth/session';
import { fileStorage } from '@proton/pass/lib/file-storage/fs';
import { FORCE_SYNC_STORAGE_PREFIX, getForceSyncStorageKey } from '@proton/pass/lib/sync/force-sync';
import { prop } from '@proton/pass/utils/fp/lens';
import { logger } from '@proton/pass/utils/logger';
import { STORAGE_PREFIX } from '@proton/shared/lib/authentication/persistedSessionStorage';
import noop from '@proton/utils/noop';

export const B2B_STORAGE_KEY = 'b2bEvents';
export const SETTINGS_STORAGE_KEY = 'settings';
export const TELEMETRY_STORAGE_KEY = 'telemetry';
export const SPOTLIGHT_STORAGE_KEY = 'onboarding';

const getStorageKey = (prefix: string) => (localID?: number) =>
    localID !== undefined ? `${prefix}::${localID}` : prefix;

export const getSessionKey = (localId?: number) => `${STORAGE_PREFIX}${localId ?? 0}`;
export const getLocalIDFromSessionKey = (key: string) => parseInt(key.replace(STORAGE_PREFIX, ''), 10);

export const getSettingsStorageKey = getStorageKey(SETTINGS_STORAGE_KEY);
export const getTelemetryStorageKey = getStorageKey(TELEMETRY_STORAGE_KEY);
export const getSpotlightStorageKey = getStorageKey(SPOTLIGHT_STORAGE_KEY);

const LOCALID_STORAGE_KEYS = [
    SETTINGS_STORAGE_KEY,
    TELEMETRY_STORAGE_KEY,
    SPOTLIGHT_STORAGE_KEY,
    FORCE_SYNC_STORAGE_PREFIX,
];
const LOCALID_STORAGE_RE = new RegExp(`^(?:${LOCALID_STORAGE_KEYS.join('|')})::(\\d+)`);
/** B2B events used to be indexed by LocalID, they are now indexed by UserID */
const LEGACY_B2B_STORAGE_RE = new RegExp(`^${B2B_STORAGE_KEY}::\\d+$`);

export const clearUserLocalData = (localID: number) => {
    localStorage.removeItem(getSessionKey(localID));
    localStorage.removeItem(getSettingsStorageKey(localID));
    localStorage.removeItem(getTelemetryStorageKey(localID));
    localStorage.removeItem(getSpotlightStorageKey(localID));
    localStorage.removeItem(getForceSyncStorageKey(localID));
    localStorage.removeItem(getBiometricsStorageKey(localID));

    /** Completely wipes all data from file storage on logout.
     * Note: If multiple tabs are open, this may interfere with
     * ongoing read/write operations in other tabs. This is considered
     * an acceptable edge-case for ensuring thorough data cleanup */
    void fileStorage.clearAll();
};

export const localGarbageCollect = async (encryptedSessions: EncryptedAuthSession[]): Promise<number[]> => {
    const dbs = await getPassDBs();
    const userIDs = new Set(encryptedSessions.map(prop('UserID')));
    const localIDs = new Set(encryptedSessions.map(prop('LocalID')));
    const garbagedLocalIDs = new Set<number>();

    /** Remove legacy non-indexed storage keys */
    localStorage.removeItem(TELEMETRY_STORAGE_KEY);
    localStorage.removeItem(B2B_STORAGE_KEY);

    /** Wipe any local database that cannot be resumed
     * due to a missing local session */
    for (const db of dbs) {
        const userID = getPassDBUserID(db);
        if (!userIDs.has(userID)) {
            logger.debug(`[GarbageCollect] Clearing stale database for ${userID}`);
            await deletePassDB(userID).catch(noop);
        }
    }

    /** Check for localID indexed storage keys : if we do not have a valid
     * session for this entry, remove it */
    Object.keys(localStorage).forEach((key) => {
        if (LEGACY_B2B_STORAGE_RE.test(key)) localStorage.removeItem(key);

        const match = key.match(LOCALID_STORAGE_RE);
        if (match) {
            const localID = parseInt(match[1], 10);
            if (Number.isFinite(localID) && !localIDs.has(localID)) {
                garbagedLocalIDs.add(localID);
                logger.debug(`[GarbageCollect] Clearing stale "${key}" storage`);
                localStorage.removeItem(key);
            }
        }
    });

    return Array.from(garbagedLocalIDs);
};
