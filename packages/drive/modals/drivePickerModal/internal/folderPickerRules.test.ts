import { FolderBlockedReason, getFolderBlockedReason } from './folderPickerRules';
import { UploadBlockedReason } from './types';

it.each([
    [UploadBlockedReason.Checking, FolderBlockedReason.Checking],
    [UploadBlockedReason.Unavailable, FolderBlockedReason.Unavailable],
    [UploadBlockedReason.ReadOnly, FolderBlockedReason.ViewOnly],
    [UploadBlockedReason.DeviceRoot, FolderBlockedReason.NotAFolder],
    [UploadBlockedReason.NotAFolder, FolderBlockedReason.NotAFolder],
    [undefined, undefined],
])('checks folder availability for %s', (input, expected) => {
    expect(getFolderBlockedReason(input)).toBe(expected);
});

it('allows a computer root only when the host asks for it', () => {
    expect(getFolderBlockedReason(UploadBlockedReason.DeviceRoot, true)).toBeUndefined();
    expect(getFolderBlockedReason(UploadBlockedReason.NotAFolder, true)).toBe(FolderBlockedReason.NotAFolder);
});
