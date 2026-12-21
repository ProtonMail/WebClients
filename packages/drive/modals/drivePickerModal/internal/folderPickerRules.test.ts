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
