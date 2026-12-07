import { MAX_NAME_LENGTH } from '@proton/shared/lib/drive/constants';

import { validateNodeName } from './validateNodeName';

describe('validateNodeName', () => {
    // Replaces e2e: tests/drive/features/actions/rename/rename-file.test.ts > rename file > is not allowed when empty
    it('returns error if name is empty', () => {
        const result = validateNodeName('');
        expect(result).toMatch(/must not be empty/i);
    });

    // Replaces e2e: tests/drive/features/actions/rename/rename-album.test.ts > Album renaming > ${testName}
    // Replaces e2e: tests/drive/features/create-folder.test.ts > create folder > Max length is 255 characters
    it('returns error if name is too long', () => {
        const longName = 'a'.repeat(MAX_NAME_LENGTH + 1);
        const result = validateNodeName(longName);
        expect(result).toMatch(/must be.*long at most/i);
    });

    // Replaces e2e: tests/drive/features/create-folder.test.ts > create folder > should allow to save with special characters in name except slash
    it('returns error if name contains slash', () => {
        const result = validateNodeName('foo/bar');
        expect(result).toMatch(/must not contain slashes/i);
    });

    it('returns undefined for valid name', () => {
        const result = validateNodeName('valid-name');
        expect(result).toBeUndefined();
    });

    // Replaces e2e: tests/drive/features/actions/rename/rename-album.test.ts > Album renaming > ${testName}
    // Replaces e2e: tests/drive/features/create-folder.test.ts > create folder > Max length is 255 characters
    it('accepts a name of exactly the maximum length', () => {
        expect(validateNodeName('a'.repeat(MAX_NAME_LENGTH))).toBeUndefined();
    });

    // Replaces e2e: tests/drive/features/actions/rename/rename-album.test.ts > Album renaming > ${testName}
    // Replaces e2e: tests/drive/features/create-folder.test.ts > create folder > should allow to save with special characters in name except slash
    it('accepts special characters and emojis', () => {
        expect(validateNodeName('.folder-name.\u200e \u200e..name*.')).toBeUndefined();
        expect(validateNodeName('renamed_vacation***')).toBeUndefined();
        expect(validateNodeName('😎🌴vacation')).toBeUndefined();
    });
});
