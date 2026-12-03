import { afterEach, describe, expect, it, vi } from 'vitest';

import { getChatFilesFolderUidStorageKey } from '../chatAttachments/chatFilesFolderStorageKey';
import { purgeUserBackgrounds } from './purge';

vi.mock('./cache/backgroundCache', () => ({
    pruneOrphanBackgroundNamespaces: vi.fn(),
    purgeBackgroundNamespace: vi.fn().mockResolvedValue(undefined),
}));

describe('purgeUserBackgrounds', () => {
    afterEach(() => {
        localStorage.clear();
    });

    it('forgets the chat files folder of the user who logs out, and only theirs', async () => {
        localStorage.setItem(getChatFilesFolderUidStorageKey('user-1'), JSON.stringify('folder-1'));
        localStorage.setItem(getChatFilesFolderUidStorageKey('user-2'), JSON.stringify('folder-2'));

        await purgeUserBackgrounds('user-1');

        expect(localStorage.getItem(getChatFilesFolderUidStorageKey('user-1'))).toBeNull();
        expect(localStorage.getItem(getChatFilesFolderUidStorageKey('user-2'))).not.toBeNull();
    });
});
