// Fake Drive data, with no server, for Storybook and other apps' tests: `createFakeDriveVolume(config)` builds the volume, and
// `setDriveClientsForTest` makes `@proton/drive/sdk` and the shared modals use it.
export {
    type FakeVolumeConfig,
    type FakeVolumeItem,
    FakeDrivePhotosClient,
    MoveCopyPickerProvider,
    createFakeDriveVolume,
    setDriveClientsForTest,
} from '../../../modules/testing';
