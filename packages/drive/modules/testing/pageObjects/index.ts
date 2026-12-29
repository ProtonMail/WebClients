// Page objects shared by the Drive e2e tests (Playwright), browser tests (Vitest browser mode) and happy-dom tests:
// each class takes a `PageDriver`. Query by role, text or test id;
// `driver.actions.css()` is a temporary escape hatch, see its NOTE.
export { AddPhotosToAlbumModal } from './internal/AddPhotosToAlbumModal';
export { AlbumOptions, AlbumTags, AlbumViewOptions, AlbumsPage, AlbumsToolbarBtns } from './internal/AlbumsPage';
export { BaseModal } from './internal/BaseModal';
export { BasePage } from './internal/BasePage';
export { BaseSpotlight } from './internal/BaseSpotlight';
export { BookmarkSpotlight } from './internal/BookmarkSpotlight';
export { CancelAllTransfersModal } from './internal/CancelAllTransfersModal';
export { CancelFailedTransfersModal } from './internal/CancelFailedTransfersModal';
export { ComputersPage, ComputersToolbarBtns } from './internal/ComputersPage';
export {
    type EmptyPageTextInfo,
    FIVE_SECONDS,
    FileBrowserLayout,
    LeaveShareModalText,
    MimeType,
    MobileApps,
    NOTIFICATION_TIMEOUT,
    NotificationsText,
    PHOTOS,
    PUBLIC_LINK_LOAD,
    PreviewType,
    Section,
    ShareModalText,
    SharedUrlLoadState,
    type UsingComponent,
    VersionsRetentionPeriod,
    VolumeAlert,
    EasySwitchText,
    WAIT_FOR_EVENT_LOOP,
    WAIT_FOR_LOAD,
    WAIT_FOR_SHARE_LOAD,
    getItemSharedNotificationText,
    getNotificationName,
    getPhotosAddedToAlbumNotificationText,
    getPhotosRemovedFromAlbumNotificationText,
    getRemoveDeviceText,
    getVersionHistoryTime,
} from './internal/constants';
export { ContextMenu, ContextMenuButtons } from './internal/ContextMenu';
export { CopyModal } from './internal/CopyModal';
export { CreateAlbumModal } from './internal/CreateAlbumModal';
export { CreateFileModal } from './internal/CreateFileModal';
export { CreateFolderModal } from './internal/CreateFolderModal';
export { DeleteAlbumModal } from './internal/DeleteAlbumModal';
export { DeleteVersionHistoryModal } from './internal/DeleteVersionHistoryModal';
export { DiscardChangesModal } from './internal/DiscardChangesModal';
export { DocsDownloadModal } from './internal/DocsDownloadModal';
export type {
    CheckOptions,
    PageActions,
    PageAssertions,
    PageDriver,
    PageLocator,
    PageRoot,
    RoleOptions,
} from './internal/driver';
export { DriveSettingsRecoveryPage } from './internal/DriveSettingsRecoveryPage';
export { DriveSettingsVersionHistoryPage } from './internal/DriveSettingsVersionHistoryPage';
export { DuplicateFileModal } from './internal/DuplicateFileModal';
export { EmptyFileUploadModal } from './internal/EmptyFileUploadModal';
export { EmptyTrashModal } from './internal/EmptyTrashModal';
export { EmptyTrashNotification } from './internal/EmptyTrashNotification';
export { FileBrowser } from './internal/FileBrowser';
export { AdvancedDetailsRows, DetailsRow, FileDetailsModal } from './internal/FileDetailsModal';
export { FilePickerModal } from './internal/FilePickerModal';
export { FolderPickerModal } from './internal/FolderPickerModal';
export { GiftSpotlight } from './internal/GiftSpotlight';
export { LargeFileUploadModal } from './internal/LargeFileUploadModal';
export { LeaveAlbumShareModal } from './internal/LeaveAlbumShareModal';
export { LeaveShareModal } from './internal/LeaveShareModal';
export { LockedVolumeModal } from './internal/LockedVolumeModal';
export { MoveToFolderModal } from './internal/MoveToFolderModal';
export { MyFilesPage, MyFilesToolbarBtns } from './internal/MyFilesPage';
export { Notifications } from './internal/Notifications';
export { PermanentlyDeleteModal } from './internal/PermanentlyDeleteModal';
export { PhotoTags, PhotosPage, PhotosToolbarBtns } from './internal/PhotosPage';
export { PreviewPage } from './internal/PreviewPage';
export { RemoveBookmarkModal } from './internal/RemoveBookmarkModal';
export { RemoveDeviceModal } from './internal/RemoveDeviceModal';
export { RemovePhotoFromAlbumModal } from './internal/RemovePhotoFromAlbumModal';
export { RenameAlbumModal } from './internal/RenameAlbumModal';
export { RenameModal } from './internal/RenameModal';
export { RestoreModal } from './internal/RestoreModal';
export { RevisionsModal } from './internal/RevisionsModal';
export { SearchField } from './internal/SearchField';
export { SearchPage } from './internal/SearchPage';
export { SettingsDrawer } from './internal/SettingsDrawer';
export { SharedLinksPage, SharedToolbarBtns } from './internal/SharedLinksPage';
export { SaveInDriveButtonStatus, SharedUrlLinkPage, SpotlightStatus } from './internal/SharedUrlLinkPage';
export { SharedWithMeBtns, SharedWithMePage } from './internal/SharedWithMePage';
export { ShareLinkModal } from './internal/ShareLinkModal';
export { DropdownButtonsNames, ShareModal, ShareWithAnyoneDropdownButtonsNames } from './internal/ShareModal';
export { ShareModalSettings } from './internal/ShareModalSettings';
export { Sidebar } from './internal/Sidebar';
export { StopSharingModal } from './internal/StopSharingModal';
export { StopTransfersModal } from './internal/StopTransfersModal';
export { SubmitReportModal } from './internal/SubmitReportModal';
export { Toolbar, ToolbarButtons } from './internal/Toolbar';
export {
    type TransferRowButtons,
    TransferManager,
    TransferRowTestId,
    TransferStatus,
} from './internal/TransferManager';
export { TrashPage, TrashToolbarBtns } from './internal/TrashPage';
export { VideoPlayer } from './internal/VideoPlayer';
export type { ChosenFile } from './internal/driver';
export type { UploadFile, UploadFolder } from './internal/BasePage';
