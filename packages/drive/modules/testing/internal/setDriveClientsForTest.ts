import type { ProtonDriveClient } from '@protontech/drive-sdk';

import { sdkClients } from '../../../internal/sdkClients';
import type { ProtonDrivePhotosClient } from '../../../sdk';

/**
 * Makes `getDrive`, `getDriveForPhotos` and `useDrive` return the given clients, so tests inject fakes
 * instead of mocking `@proton/drive/sdk`. `createSearchDriveInstance` returns `search`, the drive client by default,
 * and ignores its `latestEventIdProvider`.
 */
export function setDriveClientsForTest({
    drive,
    photos,
    search = drive,
}: {
    drive: ProtonDriveClient;
    photos: ProtonDrivePhotosClient;
    search?: ProtonDriveClient;
}) {
    sdkClients.drive = drive;
    sdkClients.photos = photos;
    sdkClients.searchForTest = search;
}
