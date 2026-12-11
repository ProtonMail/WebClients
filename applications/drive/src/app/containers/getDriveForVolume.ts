import { getNodeEntity } from '@proton/drive/legacy/sdkUtils/getNodeEntity';
import { getDrive, getDriveForPhotos, splitNodeUid } from '@proton/drive/sdk';

// The URL only has a volume ID --> compare it with the photos root volume to pick the client.
export const getDriveForVolume = async (volumeId: string) => {
    const photosRoot = await getDriveForPhotos()
        .getMyPhotosRootFolder()
        .then(getNodeEntity)
        .catch(() => undefined);
    const isPhotosVolume = photosRoot !== undefined && splitNodeUid(photosRoot.node.uid).volumeId === volumeId;
    return isPhotosVolume ? getDriveForPhotos() : getDrive();
};
