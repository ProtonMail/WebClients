import type { ProtonDriveClient } from '@protontech/drive-sdk';

import { sdkClients } from '../../../internal/sdkClients';
import type { ProtonDrivePhotosClient } from '../../../sdk';

/**
 * Makes `getDrive`, `getDriveForPhotos` and `useDrive` return the given clients, so tests inject fakes
 * instead of mocking `@proton/drive/sdk`.
 */
export function setDriveClientsForTest({
    drive,
    photos,
}: {
    drive: ProtonDriveClient;
    photos: ProtonDrivePhotosClient;
}) {
    sdkClients.drive = drive;
    sdkClients.photos = photos;
}
