// Texts and names the shared page objects need. The e2e tests' `tests/drive/data/itemNames.ts` re-exports them.

export enum VolumeAlert {
    alertBannerUnlockText = 'Your files are no longer accessible due to a password reset. Re-upload the old encryption key to regain the access.',
    alertBannerRestoreText = 'Some of your files are no longer accessible. Restore the access to your files.',
    modalText = 'One of your encrypted drives is locked. This is most likely due to a recent password reset.',
    radioButtonUnlock = 'Unlock drive (recommended)',
    radioUnlockText = 'Unlock drive to recover files',
    radioUnlockLaterText = 'Unlock laterContinue using',
    radioButtonDelete = 'Delete locked',
    radioDeleteText = 'Permanently delete all files in your locked drive',
    recoveryModalHeader = 'File recovery process',
    recoveryModalFooter1 = 'Would you like to restore your files?',
    recoveryModalFooter2 = 'Recovery process might take some time.',
    deleteVolumeHeading = 'This will permanently delete all files in your locked drive.',
    deleteVolumeHeading2 = 'Note: data may still be available locally on devices where you have installed Proton Drive.',
    deleteVolumeCheckbox = 'Yes, I want to permanently delete my old files',
}

export enum LeaveShareModalText {
    header = 'Confirmation required',
    text = 'You are about to leave the shared item. You will not be able to access it again until the owner shares it with you.Are you sure you want to proceed?',
}

export enum Section {
    context = 'context',
    toolbar = 'toolbar',
    CTA = 'CTA',
    dragAndDrop = 'drag-and-drop',
}

export const getRemoveDeviceText = function (deviceName: string) {
    return `When you remove ${deviceName} as a synced device, all folders added to My Computers from this device will be permanently deleted from Proton Drive.If those files are not fully downloaded locally on ${deviceName} you will lose access to them.This can NOT be undone. Please enter the device name to confirm removal.Device name`;
};

export enum FileBrowserLayout {
    Grid = 'Grid',
    List = 'List',
}

/** Events loop (on upload) is usually 35 seconds, but on .black there is a delay.
 * Ideally event should be processed right away but if API is bit slower (which it is on black)
 * it might not manage in time and then it will come with the next background event poll.
 */
export const WAIT_FOR_EVENT_LOOP = 35 * 1000;

/** adding timeout to increase waiting for a notification and resolve flakiness
 * avoid checking for a notification too fast
 */
export const NOTIFICATION_TIMEOUT = 30 * 1000;

export enum VersionsRetentionPeriod {
    none = `Don't keep versions`,
    seven = '7 days',
    thirty = '30 days',
    oneEighty = '180 days',
    threeSixtyFive = '365 days',
    tenYears = '10 years',
}

export const getVersionHistoryTime = (period: VersionsRetentionPeriod) => {
    if (period === VersionsRetentionPeriod.none) {
        return 'Previous versions are not saved';
    }
    return `Previous versions are kept for ${period}`;
};

export enum EmptyModalsText {
    shareModalHeader = 'You have no files to share',
    shareModalInfo = 'Go to "My files" and upload some files first.',
}

export enum ShareModalText {
    header = 'Share',
    publicLinkSettingsHeader = 'Public link settings',
    discardHeader = 'Discard changes?',
    stopSharingHeader = 'Stop sharing?',
    stopSharingText = 'This action will delete the link and revoke access for all users.',
    expirationDatePickerHeading = 'Minicalendar',
}

/**
 * Set to 3 minutes
 */
export const WAIT_FOR_SHARE_LOAD = 3 * 60 * 1000;

export enum NotificationsText {
    successMove = 'movedUndo',
    movedToTrash = 'moved to trashUndo',
    restoredFromTrash = 'restored from trashUndo',
    successRename = 'renamed successfully',
    successCreate = 'created successfully',
    emptyTrash = 'All items deleted permanently from trash',
    permanentlyDeleted = 'deleted permanently from trash',
    errorRestoreParent = 'This file or folder is no longer available. A parent folder has been deleted.',
    errorSameName = 'A file or folder with that name already exists',
    errorSameNameMove = 'An item with that name already exists in destination folder',
    errorMoveToSubFolder = 'Cannot move a folder into a sub-folder',
    invalidPassword = 'Incorrect password. Please try again.',
    stopShare = 'You stopped sharing this item',
    deleteLink = 'The link to your item was deleted',
    savedSettingsShare = 'Your settings have been changed successfully',
    stopMultipleShare = 'links to your items were deleted',
    errorCreate = 'A file or folder with that name already exists',
    successCopyLink = 'Secure link copied',
    deletedVolume = 'Your old files will be deleted in 72 hours',
    computerDecryptError = 'Error decrypting a computer',
    maxDevices = 'You have reached the maximum number of synced computers',
    successDeviceRename = 'Device renamed',
    successDeviceRemove = 'Device removed',
    successCopyInviteLink = 'Invite link copied',
    successShareInviteAccepted = 'Share invitation accepted successfully',
    successShareInviteDeclined = 'Share invitation declined',
    successLeaveShare = 'File removed',
    successRemoveBookmark = 'Selected item was successfully removed from your list',
    successRemoveMultipleBookmark = 'Selected items were successfully removed from your list',
    successUpdatePublicLink = 'Public link access updated',
    successDelete = 'deleted permanently',
    successAlbumCoverChange = 'Photo is set as album cover',
    successAlbumRename = 'Album renamed successfully',
    deletedAlbum = 'has been successfully deleted',
    photoSaved = 'Photo saved to your Drive',
    markedAsFavorite = 'Photo was copied to stream and marked favorite there.',
}

export const getItemSharedNotificationText = (itemName: string) => {
    return `"${itemName}" shared`;
};

/**
 * Replicates the app's getEllipsedName (truncate to 30 chars) for use in notification assertions.
 */
export const getNotificationName = (name: string, maxLength = 30) => {
    const omission = '…';
    if (name.length <= maxLength) {
        return name;
    }
    return name.substring(0, maxLength - omission.length) + omission;
};

export type EmptyPageTextInfo = {
    headerText?: string;
    // a list when the empty view shows several paragraphs, in the order they are rendered
    infoText?: string | string[];
    buttonText?: string;
};

export type UsingComponent = Section.toolbar | Section.context | Section.CTA | Section.dragAndDrop;

export const PHOTOS = 'Photos';

/**
 * Wait time for general loading.
 * Set to 1 minute.
 */
export const WAIT_FOR_LOAD = 60 * 1000;

/**
 * Public URL loading time set to 20 seconds should be sufficient.
 */
export const PUBLIC_LINK_LOAD = 20 * 1000;

export const FIVE_SECONDS = 5 * 1000;

export const getPhotosAddedToAlbumNotificationText = (nbPhotos: number, albumName: string) => {
    if (nbPhotos === 1) {
        return `1 photo have been added to "${albumName}"`;
    }
    return `${nbPhotos} photos have been added to "${albumName}"`;
};

export const getPhotosRemovedFromAlbumNotificationText = (nbPhotos: number, albumName: string) => {
    if (nbPhotos === 1) {
        return `1 photo have been removed from "${albumName}"`;
    }
    return `${nbPhotos} photos have been removed from "${albumName}"`;
};

export enum SharedUrlLoadState {
    missing = 'missing',
    password = 'password',
    share = 'share',
}

export enum MobileApps {
    DRIVE_IOS_APP = 'https://apps.apple.com/app/proton-drive-cloud-storage/id1509667851',
    DRIVE_ANDROID_APP = 'https://play.google.com/store/apps/details?id=me.proton.android.drive',
}

export enum PreviewType {
    image = 'image',
    pdf = 'pdf',
    txt = 'text',
}

export enum MimeType {
    jpeg = 'image/jpeg',
    txt = 'text/plain',
    json = 'application/json',
    pdf = 'application/pdf',
    webm = 'video/webm',
    mp4 = 'video/mp4',
}

export enum EasySwitchText {
    sidebarEntry = 'Import from Google',
    introTitle = 'Easy Switch from Google Drive',
    grantAccessTitle = 'Sign in and grant access',
    importStartedTitle = 'Import started',
    continueButton = 'Continue',
    signInWithGoogleButton = 'Sign in with Google',
    gotItButton = 'Got it',
}
