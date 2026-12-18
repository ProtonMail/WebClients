import type { ProtonDriveClient } from '@protontech/drive-sdk';
import { onTestFinished } from 'vitest';

import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import { ValidationError } from '../../../../sdk';

/**
 * Serves the public link of the item `uid` (for example `volume~folder`) through `drive.experimental.getURLAccessInfo`
 * and `authURLAccess`, as the public page opens it. The link is the item's `share.shareUrl` in the fake volume, with its
 * custom password. No link or an expired one: the backend answers "does not exist". A wrong password fails as the
 * backend does. Opening the link (no password or the right one) is not served yet: it comes with the public page
 * browser tests. Call it inside a test: reaching that fails the test.
 */
export const serveFakePublicLink = (drive: ProtonDriveClient, uid: string) => {
    const notServed = new Error('Opening a public link is not served yet: it comes with the public page browser tests');
    let opened = false;
    // The page shows its not found page for any error, so fail the test at its end too.
    onTestFinished(() => {
        if (opened) {
            throw notServed;
        }
    });

    const openLink = async () => {
        const urlAccess = (await drive.getSharingInfo(uid))?.urlAccess;
        const expired = !!urlAccess?.expirationTime && urlAccess.expirationTime <= new Date();
        if (!urlAccess || expired) {
            throw new ValidationError('This file or folder does not exist', API_CUSTOM_ERROR_CODES.NOT_FOUND);
        }
        return urlAccess;
    };

    drive.experimental.getURLAccessInfo = async () => {
        const { customPassword } = await openLink();
        return { isCustomPasswordProtected: !!customPassword, isLegacy: false, vendorType: 0 };
    };
    drive.experimental.authURLAccess = async (_url, password) => {
        const { customPassword } = await openLink();
        if (customPassword && password !== customPassword) {
            throw new ValidationError('Invalid SRP parameter', API_CUSTOM_ERROR_CODES.PERMISSION_DENIED);
        }
        opened = true;
        throw notServed;
    };
};
