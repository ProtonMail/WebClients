import { add, format } from 'date-fns';
import { describe, expect } from 'vitest';

import type { Notifications, ShareModalSettings } from '@proton/drive/modules/testing/pageObjects';
import { NotificationsText } from '@proton/drive/modules/testing/pageObjects';
import { dateLocale } from '@proton/shared/lib/i18n';

import { driveTest as test } from '../../utils/tests/driveTest';

// Same data as tests/drive/features/share/url/set-password.test.ts.
const removePassword = {
    name: 'text.txt',
    mime: 'text/plain',
    // A random word of 10 letters in the e2e test.
    share: { shareUrl: { permission: 'read', password: 'qwertyuiop' } },
} as const;
const passwordToSet = 'custom-password';

// As the e2e `submitShareChanges`.
const submitShareChanges = async (shareModalSettings: ShareModalSettings, notifications: Notifications) => {
    await shareModalSettings.verifySubmitButtonState();
    await shareModalSettings.submit();
    await shareModalSettings.waitToFinishLoading({
        timeout: 10_000,
        message: 'Should close settings modal once changes are updated',
    });

    await notifications.verifySuccessText(NotificationsText.savedSettingsShare);
    await notifications.waitForNoNotification();
};

// Same as tests/drive/features/share/url/expiration-management.test.ts, in the app's locale (en-US).
const expirationDate = format(add(new Date(), { days: 1 }), 'MMM d, yyyy', { locale: dateLocale });
const expirationFile = 'abcde.txt';

describe('Public link settings', () => {
    describe('custom password', () => {
        test.scoped({ url: '/shared-urls', volumeConfig: { customPassword: removePassword } });

        // Same check as e2e set-password.test.ts "custom password can be toggled off".
        test('removes a custom password', async ({
            drive,
            sharedLinksPage,
            notifications,
            shareModal,
            shareModalSettings,
        }) => {
            await sharedLinksPage.shareItemWithPassword(removePassword.name, passwordToSet);

            await sharedLinksPage.manageLink(removePassword.name);
            await shareModal.openPublicLinkSettings();
            await shareModalSettings.verifySubmitButtonState({ enabled: false });

            await shareModalSettings.togglePassword({ enabled: false });
            await submitShareChanges(shareModalSettings, notifications);
            expect((await drive.getSharingInfo('volume~customPassword'))?.urlAccess?.customPassword).toBeUndefined();
        });
    });

    describe('expiration', () => {
        test.scoped({
            url: '/shared-urls',
            volumeConfig: { randomFile: { name: expirationFile, share: { shareUrl: { permissions: 'read' } } } },
        });

        // Same check as e2e expiration-management.test.ts "set and unset expiration date".
        test('sets an expiration date on a link, then removes it', async ({
            notifications,
            sharedLinksPage,
            shareModal,
            shareModalSettings,
            fileBrowser,
        }) => {
            // Set expiration
            await sharedLinksPage.manageLink(expirationFile);
            await shareModal.toggleShareWithAnyone();
            await shareModal.openPublicLinkSettings();
            await shareModalSettings.verifySubmitButtonState({ enabled: false });
            await shareModalSettings.setExpirationDate(expirationDate);
            await shareModalSettings.verifySubmitButtonState();
            await shareModalSettings.submit();
            await notifications.verifySuccessText(NotificationsText.savedSettingsShare);
            await notifications.waitForNoNotification();

            // Reload modal and check if it was properly stored
            await shareModal.close();
            await shareModal.waitForClosed();
            await sharedLinksPage.manageLink(expirationFile);
            await shareModal.openPublicLinkSettings();
            await shareModalSettings.verifyExpirationDate(expirationDate);

            // Unset expiration
            await shareModalSettings.verifySubmitButtonState({ enabled: false });
            await shareModalSettings.toggleExpiration({ enabled: false });
            await shareModalSettings.verifySubmitButtonState();
            await shareModalSettings.submit();
            await fileBrowser.waitToFinishLoading();
            await notifications.verifySuccessText(NotificationsText.savedSettingsShare);

            // Reload modal and check if it was properly stored
            await shareModal.close();
            await shareModal.waitForClosed();
            await sharedLinksPage.manageLink(expirationFile);
            await shareModal.openPublicLinkSettings();
            await shareModalSettings.verifyExpirationToggle({ enabled: false });
            await shareModalSettings.verifyExpirationInputNotVisible();
        });
    });
});
