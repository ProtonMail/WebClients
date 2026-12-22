import { CompatRouter } from 'react-router-dom-v5-compat';

import { describe, it, onTestFinished } from 'vitest';

import AuthenticationProvider from '@proton/components/containers/authentication/Provider';
import NotificationsChildren from '@proton/components/containers/notifications/Children';
import { featureFlagStore } from '@proton/drive/modules/flags';
import { type FakeVolumeConfig, createFakeDriveVolume } from '@proton/drive/modules/testing';
import { createHappyDomPageDriver } from '@proton/drive/modules/testing/happyDomPageDriver';
import { Notifications, SharedUrlLinkPage, SharedUrlLoadState } from '@proton/drive/modules/testing/pageObjects';
import { serveFakePublicLink } from '@proton/drive/modules/testing/publicLink';
import { renderWithDrive } from '@proton/drive/modules/testing/renderWithDrive';
import createAuthenticationStore from '@proton/shared/lib/authentication/createAuthenticationStore';

import { PublicPage } from './PublicPage';

const driver = createHappyDomPageDriver();
const notifications = new Notifications(driver);
const sharedUrlLinkPage = new SharedUrlLinkPage(driver, notifications);

/**
 * The public page of the item `uid`, as an anonymous visitor, at `/urls/TOKEN#generatedPassword` as the page reads it from the
 * address bar. Above it, as UrlsApp: the authentication store of a visitor with no session.
 */
const renderPublicPage = async (volume: FakeVolumeConfig, uid: string) => {
    const { drive } = createFakeDriveVolume(volume, { author: 'owner@example.com' });
    serveFakePublicLink(drive, uid);
    // Every flag off. The flag store is a vanilla zustand store, which the zustand mock does not reset: put it back.
    const { isEnabled } = featureFlagStore.getState();
    featureFlagStore.setState({ isEnabled: () => false });

    const previousUrl = window.location.href;
    const link = (await drive.getSharingInfo(uid))?.urlAccess;
    if (!link) {
        throw new Error('Expected a public link in the test volume');
    }
    const { pathname, hash } = new URL(link.url);
    window.history.replaceState({}, '', pathname + hash);
    onTestFinished(() => {
        featureFlagStore.setState({ isEnabled });
        window.history.replaceState({}, '', previousUrl);
    });

    const values = new Map<string, unknown>();
    const authentication = createAuthenticationStore({
        initialAuth: false,
        store: { set: (key, value) => values.set(key, value), get: (key) => values.get(key), flush: () => {} },
    });

    renderWithDrive(
        <CompatRouter>
            <AuthenticationProvider store={authentication}>
                <NotificationsChildren />
                <PublicPage />
            </AuthenticationProvider>
        </CompatRouter>,
        { drive, initialUrl: pathname }
    );
};

describe('PublicPage', () => {
    // Same check as e2e shared-file.test.ts "fails with wrong password".
    it('says that the password is wrong, and asks for it again', async () => {
        await renderPublicPage(
            {
                sharedJpg: {
                    name: 'sharedWithPassword.jpg',
                    mime: 'image/jpeg',
                    share: { shareUrl: { permission: 'read', password: 'secret' } },
                },
            },
            'volume~sharedJpg'
        );

        await sharedUrlLinkPage.hasMounted({ expectedState: SharedUrlLoadState.password });
        await sharedUrlLinkPage.enterPassword('secretabc');
        await notifications.verifyErrorText('Incorrect password. Please try again.');

        await sharedUrlLinkPage.verifyPasswordRequested();
        await sharedUrlLinkPage.verifyFileNotLoaded('sharedWithPassword.jpg');
    });

    // Same check as e2e shared-file.test.ts "Expired link shows non-existing or expired page".
    it('shows the not found page for an expired link', async () => {
        await renderPublicPage(
            {
                sharedHtml: {
                    name: 'shared.html',
                    mime: 'text/html',
                    share: { shareUrl: { permission: 'read', expiresIn: 0 } },
                },
            },
            'volume~sharedHtml'
        );

        await sharedUrlLinkPage.hasMounted({ expectedState: SharedUrlLoadState.missing });

        await sharedUrlLinkPage.verifyEmptyList({
            headerText: "Hm, we couldn't find that one",
            infoText: 'This file may have been deleted, moved or made unavailable. Try reaching out to the file owner.',
            buttonText: 'Back to Homepage',
        });
        await sharedUrlLinkPage.verifyBackToHomeButton();
        await sharedUrlLinkPage.verifyFileNotLoaded('shared.html');
    });
});
