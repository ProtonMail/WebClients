import { beforeEach, describe, expect, it } from 'vitest';

import { loadPreferences, savePreferences } from './preferences';
import { initStorage, readItem, writeItem } from './storage';

const KEY = 'translate:custom-languages:v1';

describe('storage', () => {
    beforeEach(() => {
        window.localStorage.clear();
        window.sessionStorage.clear();
    });

    it("keeps an account's data for that account", async () => {
        await initStorage('user-a');
        writeItem(KEY, '["custom:Old English"]');
        await initStorage('user-a');
        expect(readItem(KEY)).toBe('["custom:Old English"]');
    });

    it("removes an account's data when another account opens Translate", async () => {
        await initStorage('user-a');
        writeItem(KEY, '["custom:Old English"]');
        await initStorage('user-b');
        expect(readItem(KEY)).toBeNull();
        expect(window.localStorage.getItem(KEY)).toBeNull();
    });

    it("removes an account's data when a visitor opens Translate, and keeps the visitor's in the tab only", async () => {
        await initStorage('user-a');
        writeItem(KEY, '["custom:Old English"]');
        await initStorage();
        expect(window.localStorage.getItem(KEY)).toBeNull();
        writeItem(KEY, '["custom:Klingon"]');
        expect(window.localStorage.getItem(KEY)).toBeNull();
        expect(window.sessionStorage.getItem(KEY)).toBe('["custom:Klingon"]');
    });

    it('stops reading and writing in a tab once another tab made another account the owner', async () => {
        await initStorage('user-a');
        writeItem(KEY, '["custom:Old English"]');
        // Another tab signs in as user B: it clears A's data and takes the owner mark.
        const ownerOfA = window.localStorage.getItem('translate:owner:v1');
        window.localStorage.setItem('translate:owner:v1', `not-${ownerOfA}`);
        window.localStorage.setItem(KEY, '["custom:Klingon"]');

        // The tab of A reads nothing of B's, and writes nothing into it.
        expect(readItem(KEY)).toBeNull();
        writeItem(KEY, '["custom:Old English"]');
        expect(window.localStorage.getItem(KEY)).toBe('["custom:Klingon"]');
    });

    it('does not store the user ID itself', async () => {
        await initStorage('user-a');
        expect(JSON.stringify({ ...window.localStorage })).not.toContain('user-a');
    });

    it('never saves the speaker or the reader gender', async () => {
        await initStorage('user-a');
        const preferences = loadPreferences();
        savePreferences({
            ...preferences,
            style: { ...preferences.style, speaker: 'feminine', addressee: 'masculine' },
        });
        expect(readItem('translate:preferences:v1')).not.toMatch(/speaker|addressee|feminine|masculine/);
        expect(loadPreferences().style.speaker).toBe('unknown');
    });
});
