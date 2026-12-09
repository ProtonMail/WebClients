import type { ProtonDriveClient } from '@protontech/drive-sdk';
import type { ProtonDrivePhotosClient } from '@protontech/drive-sdk/dist/protonDrivePhotosClient';

// Lives outside sdk.ts so tests can swap the clients without a public export.
export const sdkClients = {} as {
    drive: ProtonDriveClient;
    photos: ProtonDrivePhotosClient;
    searchForTest?: ProtonDriveClient;
};
