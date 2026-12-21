import type { ThumbnailType } from '@protontech/drive-sdk';

import type { DrivePickerClient } from '../../../internal/DrivePickerClient';
import { type FakeVolumeItem, createFakeDriveVolume } from '../../../modules/testing';
import { type Device, DeviceType } from '../../../sdk';
import { useDrivePickerModal } from './FilePickerModal';
import type { FilePickerModalOptions } from './types';

const pad = (index: number) => String(index).padStart(3, '0');

/** `count` image files in My files, `Photo 001.png` to `Photo <count>.png`, so the list sorts by number. */
export const manyFiles = (count: number): Record<string, FakeVolumeItem> =>
    Object.fromEntries(
        Array.from({ length: count }, (_, index) => {
            const name = `Photo ${pad(index + 1)}.png`;
            return [`photo${pad(index + 1)}`, { name, mime: 'image/png' }];
        })
    );

/** A computer, as the SDK lists it. */
const createDevice = (name: string): Device => ({
    uid: `device-${name}`,
    type: DeviceType.MacOS,
    name: { ok: true, value: name },
    rootFolderUid: `device-root-${name}`,
    creationTime: new Date('2026-01-01T00:00:00Z'),
    shareId: `device-share-${name}`,
});

/**
 * A volume with `config` in My files, and computers named `devices`. Thumbnails are not served: `requestedThumbnails`
 * lists the node UIDs the picker asked thumbnails for, in order.
 */
export const createDrive = (config: Record<string, FakeVolumeItem>, { devices = [] }: { devices?: string[] } = {}) => {
    const { drive, root } = createFakeDriveVolume(config);
    const requestedThumbnails: string[] = [];
    drive.iterateThumbnails = async function* (uids: string[], _type?: ThumbnailType) {
        for (const nodeUid of uids) {
            requestedThumbnails.push(nodeUid);
            yield { nodeUid, ok: false as const, error: 'No thumbnail in the fake' };
        }
    };
    drive.iterateDevices = async function* () {
        yield* devices.map(createDevice);
    };
    return { drive, root, requestedThumbnails };
};

export function FilePickerModalHost(options: Partial<FilePickerModalOptions> & { drive: DrivePickerClient }) {
    const { drivePickerModal, showDrivePickerModal } = useDrivePickerModal();
    return (
        <>
            <button onClick={() => showDrivePickerModal({ mode: 'file', onPick: () => {}, ...options })}>Open</button>
            {drivePickerModal}
        </>
    );
}
