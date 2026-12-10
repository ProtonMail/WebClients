import { describe, expect, it } from 'vitest';

import { createHappyDomPageDriver } from '../../../modules/testing/happyDomPageDriver';
import { Notifications, NotificationsText, ShareModalSettings } from '../../../modules/testing/pageObjects';
import { MemberRole } from '../../../sdk';
import { createDrive, openPublicLinkSettings, savedLink } from './SharingModal.setup';

const driver = createHappyDomPageDriver();
const shareModalSettings = new ShareModalSettings(driver);
const notifications = new Notifications(driver);

// As the e2e `submitShareChanges`, without closing the notification.
const submitShareChanges = async () => {
    await shareModalSettings.verifySubmitButtonState();
    await shareModalSettings.submit();
    await shareModalSettings.waitToFinishLoading({
        timeout: 10_000,
        message: 'Should close settings modal once changes are updated',
    });
    await notifications.verifySuccessText(NotificationsText.savedSettingsShare);
};

describe('Public link settings', () => {
    // Same check as e2e tests/drive/features/share/url/set-password.test.ts > set password > with one character only
    it('saves a custom password of one character', async () => {
        const { drive, uid } = await createDrive();
        await openPublicLinkSettings(driver, drive, uid);

        await shareModalSettings.setPassword('a');
        await submitShareChanges();

        expect(await savedLink(drive, uid)).toMatchObject({ role: MemberRole.Viewer, customPassword: 'a' });
    });

    // Same check as e2e tests/drive/features/share/url/set-password.test.ts > set password > limits to 50 characters
    it('does not save a custom password over 50 characters', async () => {
        const { drive, uid } = await createDrive();
        await openPublicLinkSettings(driver, drive, uid);

        await shareModalSettings.setPassword('a'.repeat(51));
        await shareModalSettings.verifySubmitButtonState({ enabled: false });
        await shareModalSettings.setPassword('a'.repeat(50));
        await submitShareChanges();

        expect(await savedLink(drive, uid)).toMatchObject({ role: MemberRole.Viewer, customPassword: 'a'.repeat(50) });
    });

    // Same check as e2e tests/drive/features/share/url/set-password.test.ts > Custom password > custom password can be toggled off
    // Starts from a link that already has a password: setting one is the first test.
    it('removes the custom password when it is toggled off and saved', async () => {
        const { drive, uid } = await createDrive({ permission: 'read', password: 'secret' });
        const linkUrl = (await savedLink(drive, uid))?.url;
        await openPublicLinkSettings(driver, drive, uid);

        await shareModalSettings.verifyToggleEnabled(shareModalSettings.passwordToggle, { enabled: true });
        await shareModalSettings.togglePassword({ enabled: false });
        await submitShareChanges();

        // The link stays, without its custom password.
        expect(await savedLink(drive, uid)).toMatchObject({ url: linkUrl, customPassword: undefined });
    });
});
