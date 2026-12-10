import { describe, it } from 'vitest';

import { ShareModal, ShareModalSettings } from '../../../modules/testing/pageObjects';
import { createVitestBrowserPageDriver } from '../../../modules/testing/vitestBrowserPageDriver';
import { createDrive, openPublicLinkSettings } from './SharingModal.setup';

const driver = createVitestBrowserPageDriver();
const shareModal = new ShareModal(driver);
const shareModalSettings = new ShareModalSettings(driver);

describe('Public link settings', () => {
    // Same check as e2e set-password.test.ts "without saving shows discard confirmation".
    // Browser: the confirmation closes and takes the settings with it, which happy-dom can't show.
    it('asks to discard an unsaved password when going back', async () => {
        const { drive, uid } = await createDrive();
        await openPublicLinkSettings(driver, drive, uid);
        await shareModalSettings.setPassword('secret');
        await shareModalSettings.back();
        await shareModalSettings.discardChanges();

        // As the e2e test, from the close button of the modal.
        await shareModal.openPublicLinkSettings();
        await shareModalSettings.setPassword('secret');
        await shareModalSettings.close();
        await shareModalSettings.discardChanges();
    });
});
