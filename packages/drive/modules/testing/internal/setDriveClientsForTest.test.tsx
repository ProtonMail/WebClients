import type { ProtonDriveClient } from '@protontech/drive-sdk';
import { renderHook } from '@testing-library/react';

import { getStoreWrapper } from '@proton/components/testing/renderWithProviders';

import {
    NodeType,
    type ProtonDrivePhotosClient,
    getDrive,
    getDriveForPhotos,
    getDrivePerNodeType,
    useDrive,
} from '../../../sdk';
import { setDriveClientsForTest } from './setDriveClientsForTest';

const drive = { name: 'drive' } as unknown as ProtonDriveClient;
const photos = { name: 'photos' } as unknown as ProtonDrivePhotosClient;

describe('setDriveClientsForTest', () => {
    beforeEach(() => {
        setDriveClientsForTest({ drive, photos });
    });

    it('serves the clients to the getters', () => {
        expect(getDrive()).toBe(drive);
        expect(getDriveForPhotos()).toBe(photos);
        expect(getDrivePerNodeType(NodeType.File)).toBe(drive);
        expect(getDrivePerNodeType(NodeType.Photo)).toBe(photos);
    });

    it('serves the clients to useDrive, search included', () => {
        const { result } = renderHook(() => useDrive(), { wrapper: getStoreWrapper().Wrapper });

        expect(result.current.drive).toBe(drive);
        expect(result.current.internal.photos).toBe(photos);
        expect(
            result.current.internal.createSearchDriveInstance({
                latestEventIdProvider: { getLatestEventId: async () => null } as never,
            })
        ).toBe(drive);
    });
});
