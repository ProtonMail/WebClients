import * as db from 'proton-pass-web/lib/database';
import {
    B2B_STORAGE_KEY,
    TELEMETRY_STORAGE_KEY,
    getSessionKey,
    getSettingsStorageKey,
    getTelemetryStorageKey,
    localGarbageCollect,
} from 'proton-pass-web/lib/storage';
import type { Mock } from 'vitest';

import type { EncryptedAuthSession } from '@proton/pass/lib/auth/session';
import { getB2BEventsStorageKey } from '@proton/pass/lib/b2b/b2b.utils';

import { clearUserLocalData } from './storage';

vi.mock(import('proton-pass-web/lib/database'), async (importOriginal) => ({
    ...(await importOriginal()),
    deletePassDB: vi.fn(),
    getPassDBs: vi.fn(),
}));

describe('storage', () => {
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {});
    const deletePassDB = (db.deletePassDB as Mock).mockImplementation(async () => {});
    const getPassDBs = (db.getPassDBs as Mock).mockImplementation(async () => []);

    beforeEach(() => {
        removeItem.mockClear();
        deletePassDB.mockClear();
        getPassDBs.mockClear();
    });

    describe('`clearUserLocalData`', () => {
        test('removes all user-specific data from localStorage', () => {
            const localID = 123;
            clearUserLocalData(localID);

            expect(removeItem).toHaveBeenCalledWith(getSessionKey(localID));
            expect(removeItem).toHaveBeenCalledWith(getSettingsStorageKey(localID));
            expect(removeItem).toHaveBeenCalledWith(getTelemetryStorageKey(localID));
        });

        test('keeps unsent B2B events for the next sign-in', () => {
            clearUserLocalData(123);
            expect(removeItem).not.toHaveBeenCalledWith(expect.stringContaining(`${B2B_STORAGE_KEY}::`));
        });
    });

    describe('`localGarbageCollect`', () => {
        test('should remove legacy non-indexed storage keys', async () => {
            await localGarbageCollect([]);
            expect(removeItem).toHaveBeenCalledWith(B2B_STORAGE_KEY);
            expect(removeItem).toHaveBeenCalledWith(TELEMETRY_STORAGE_KEY);
        });

        test('should delete stale databases', async () => {
            getPassDBs.mockResolvedValue([db.getPassDBName('1'), db.getPassDBName('002')]);
            await localGarbageCollect([{ UserID: '2', LocalID: 0 } as EncryptedAuthSession]);

            expect(deletePassDB).toHaveBeenCalledWith('1');
            expect(deletePassDB).not.toHaveBeenCalledWith('2');
        });

        test('should remove stale localID indexed storage keys', async () => {
            [0, 42].forEach((localID) => {
                localStorage.setItem(getSettingsStorageKey(localID), 'settings');
                localStorage.setItem(getTelemetryStorageKey(localID), 'telemetry');
            });

            await localGarbageCollect([{ UserID: '1', LocalID: 0 } as EncryptedAuthSession]);
            expect(removeItem).toHaveBeenCalledWith(getSettingsStorageKey(42));
            expect(removeItem).toHaveBeenCalledWith(getTelemetryStorageKey(42));

            expect(removeItem).not.toHaveBeenCalledWith(getSettingsStorageKey(0));
            expect(removeItem).not.toHaveBeenCalledWith(getTelemetryStorageKey(0));
        });

        test('should remove B2B events indexed by LocalID by previous versions', async () => {
            localStorage.setItem(`${B2B_STORAGE_KEY}::0`, 'b2b');
            await localGarbageCollect([{ UserID: '1', LocalID: 0 } as EncryptedAuthSession]);

            expect(removeItem).toHaveBeenCalledWith(`${B2B_STORAGE_KEY}::0`);
        });

        test('keeps B2B events of signed out users', async () => {
            localStorage.setItem(getB2BEventsStorageKey('42abc'), 'b2b');
            await localGarbageCollect([]);

            expect(removeItem).not.toHaveBeenCalledWith(getB2BEventsStorageKey('42abc'));
        });
    });
});
