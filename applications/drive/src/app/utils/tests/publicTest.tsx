import { CompatRouter } from 'react-router-dom-v5-compat';

import { onTestFinished } from 'vitest';

import ProtonApp from '@proton/components/containers/app/ProtonApp';
import AuthenticationProvider from '@proton/components/containers/authentication/Provider';
import ModalsChildren from '@proton/components/containers/modals/Children';
import NotificationsChildren from '@proton/components/containers/notifications/Children';
import { featureFlagStore } from '@proton/drive/modules/flags';
import { FakeDriveClient, FakeDrivePhotosClient } from '@proton/drive/modules/testing';
import {
    MyFilesPage,
    type Notifications,
    SharedUrlLinkPage,
    SharedUrlLoadState,
    ToolbarButtons,
} from '@proton/drive/modules/testing/pageObjects';
import { serveFakePublicLink } from '@proton/drive/modules/testing/publicLink';
import { renderWithDrive } from '@proton/drive/modules/testing/renderWithDrive';
import { createVitestBrowserPageDriver } from '@proton/drive/modules/testing/vitestBrowserPageDriver';
import createAuthenticationStore from '@proton/shared/lib/authentication/createAuthenticationStore';
import { UnleashClient } from '@proton/unleash/UnleashClient';
import { UnleashFlagProviderWithToolbar } from '@proton/unleash/UnleashFlagProviderWithToolbar';

import config from '../../config';
import { PublicPage } from '../../sections/publicPage/PublicPage';
import { driveTest } from './driveTest';
import { currentAppPath } from './renderDriveApp';

// The public page reads the address bar; the owner's app keeps its route in memory.
const driver = createVitestBrowserPageDriver();
const ownerDriver = createVitestBrowserPageDriver({ path: currentAppPath });

// The node of `owner` whose public link is `link`, as the backend finds it from the token.
const findSharedNode = async (owner: FakeDriveClient, link: string) => {
    const search = async (uid: string): Promise<string | undefined> => {
        if ((await owner.getSharingInfo(uid))?.urlAccess?.url === link) {
            return uid;
        }
        for await (const child of owner.iterateFolderChildren(uid)) {
            const found = await search(child.uid);
            if (found) {
                return found;
            }
        }
    };
    const found = await search((await owner.getMyFilesRootFolder()).uid);
    if (!found) {
        throw new Error(`No item of the owner has the public link ${link}`);
    }
    return found;
};

/**
 * Renders the public page (`UrlsApp`, below its bootstrap) at `link`, a link of `owner`'s volume, as an anonymous
 * visitor: in its own client, as the e2e test opens it in another browser context. The page reads the link from the
 * address bar: it is set for the test, and set back after it.
 */
const renderPublicApp = async ({ link, owner }: { link: string; owner: FakeDriveClient }) => {
    const uid = await findSharedNode(owner, link);
    const drive = new FakeDriveClient();
    serveFakePublicLink(drive, uid, { owner });

    // As UrlsApp: never started, so it makes no request and every flag is off.
    const unleashClient = new UnleashClient({
        url: 'https://unleash.example.com',
        clientKey: 'test',
        appName: 'drive',
        disableRefresh: true,
        disableMetrics: true,
        bootstrap: [],
    });
    featureFlagStore.getState().setClient(unleashClient);

    const { pathname, hash } = new URL(link);
    const previousUrl = window.location.href;
    window.history.replaceState({}, '', `${pathname}${hash}`);
    const restoreUrl = () => window.history.replaceState({}, '', previousUrl);
    onTestFinished(restoreUrl);

    // As UrlsApp: no session for an anonymous visitor.
    const values = new Map<string, unknown>();
    const authentication = createAuthenticationStore({
        initialAuth: false,
        store: { set: (key, value) => values.set(key, value), get: (key) => values.get(key), flush: () => {} },
    });

    // Same root element as app.ejs: its styles give the app the full page height.
    const appRoot = document.body.appendChild(document.createElement('div'));
    appRoot.className = 'app-root';

    renderWithDrive(
        // Same tree as UrlsApp below the bootstrap. The store, router and API come from the test providers.
        <ProtonApp config={config}>
            <CompatRouter>
                <AuthenticationProvider store={authentication}>
                    <UnleashFlagProviderWithToolbar unleashClient={unleashClient}>
                        <div className="h-full">
                            <NotificationsChildren />
                            <ModalsChildren />
                            <PublicPage />
                        </div>
                    </UnleashFlagProviderWithToolbar>
                </AuthenticationProvider>
            </CompatRouter>
        </ProtonApp>,
        { drive, photos: new FakeDrivePhotosClient(), initialUrl: pathname, container: appRoot }
    );
};

/** The public page, opened as the e2e `E2eSharedUrlLinkPage.open` does: in place of the app shown until then. */
class BrowserSharedUrlLinkPage extends SharedUrlLinkPage {
    private readonly openPublicApp: (link: string) => Promise<void>;

    constructor(notifications: Notifications, openPublicApp: (link: string) => Promise<void>) {
        super(driver, notifications);
        this.openPublicApp = openPublicApp;
    }

    async open(
        link: string,
        { expectedState }: { expectedState: SharedUrlLoadState } = { expectedState: SharedUrlLoadState.share }
    ) {
        await this.openPublicApp(link);
        await this.hasMounted({ expectedState });
        await this.fileBrowser.waitToFinishLoading();
    }
}

class BrowserMyFilesPage extends MyFilesPage {
    async open() {
        // As the e2e `hasMounted`.
        await this.fileBrowser.waitToFinishLoading();
        await this.toolbar.verifySingleButtonState({ button: ToolbarButtons.createNewFolder, visible: true });
        await this.dismissSpotlight();
    }
}

type PublicFixtures = {
    myFilesPage: BrowserMyFilesPage;
    sharedUrlLinkPage: BrowserSharedUrlLinkPage;
};

export const publicTest = driveTest.extend<PublicFixtures>({
    myFilesPage: async ({ notifications }, provide) => provide(new BrowserMyFilesPage(ownerDriver, notifications)),
    sharedUrlLinkPage: async ({ app, notifications }, provide) => {
        await provide(
            new BrowserSharedUrlLinkPage(notifications, async (link) => {
                app.unmount();
                await renderPublicApp({ link, owner: app.drive });
            })
        );
    },
});
