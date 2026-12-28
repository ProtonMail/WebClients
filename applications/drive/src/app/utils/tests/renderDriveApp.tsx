import { CompatRouter, useLocation } from 'react-router-dom-v5-compat';

import { ApiContext } from '@proton/app-context/apiContext';
import ProtonApp from '@proton/components/containers/app/ProtonApp';
import StandardPrivateApp from '@proton/components/containers/app/StandardPrivateApp';
import { DrawerProvider } from '@proton/components/hooks/drawer/useDrawer';
import { featureFlagStore } from '@proton/drive/modules/flags';
import {
    type FakePhotosConfig,
    type FakeSharedWithMeItem,
    type FakeVolumeConfig,
    createFakeDriveVolume,
    createFakePhotosVolume,
    serveSharedWithMe,
} from '@proton/drive/modules/testing';
import { renderWithDrive } from '@proton/drive/modules/testing/renderWithDrive';
import { type NodeEntity, splitNodeUid } from '@proton/drive/sdk';
import type { ModelState } from '@proton/redux-utilities/initialModelState/interface';
import { DENSITY } from '@proton/shared/lib/constants';
import { DEFAULT_USER_SETTINGS } from '@proton/shared/lib/drive/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { UserSettings } from '@proton/shared/lib/interfaces/UserSettings';
import { PhotoTag } from '@proton/shared/lib/interfaces/drive/file';
import { LinkType } from '@proton/shared/lib/interfaces/drive/link';
import { buildUser } from '@proton/shared/testing/buildUser';
import { UnleashClient } from '@proton/unleash/UnleashClient';
import { UnleashFlagProviderWithToolbar } from '@proton/unleash/UnleashFlagProviderWithToolbar';

import config from '../../config';
import MainContainer from '../../containers/MainContainer';
import { ShareState, ShareType, type ShareWithKey } from '../../legacy/store/_shares/interface';
import { useSharesStore } from '../../legacy/zustand/share/shares.store';
import { useContextMenuStore } from '../../modules/contextMenu';
import { useUserSettingsStore } from '../../modules/userSettings';
import { generateKeys, setupCryptoProxyForTesting } from './crypto';

// The legacy share layer calls the API itself, not the SDK. Until it moves to the SDK, its store starts with the
// default share of the fake volume.
const seedLegacyDefaultShare = (root: NodeEntity, creator: string) => {
    const { volumeId, nodeId } = splitNodeUid(root.uid);
    if (!root.deprecatedShareId) {
        throw new Error('The root of My files has no share');
    }
    const share: ShareWithKey = {
        shareId: root.deprecatedShareId,
        rootLinkId: nodeId,
        volumeId,
        creator,
        isLocked: false,
        isDefault: true,
        possibleKeyPackets: [],
        type: ShareType.default,
        linkType: LinkType.FOLDER,
        state: ShareState.active,
        createTime: 0,
        addressId: 'address',
        key: '',
        passphrase: '',
        passphraseSignature: '',
        memberships: [],
    };
    useSharesStore
        .getState()
        .setLoadUserSharesPromise(Promise.resolve({ defaultShareId: share.shareId, shares: [share] }));
    useSharesStore.getState().setDefaultSharePromise(Promise.resolve(share));
};

// The API calls the app makes on start that need an answer. Any other call gets `{}`, as with the test API.
const api: Api = async <T,>(args: object) =>
    ('url' in args && args.url === 'importer/v1/importers' ? { Importers: [] } : {}) as T;

// A model of the account store, as loaded.
const loaded = <T,>(value: T): ModelState<T> => ({
    value,
    error: undefined,
    meta: { fetchedAt: Date.now(), fetchedEphemeral: true },
});

// CryptoProxy takes one endpoint: set it up once per test file, with the user keys.
let userKeys: ReturnType<typeof generateKeys> | undefined;

// The app's router keeps its route in memory, not in the page URL.
let appPath = '/';
const RecordAppPath = () => {
    appPath = useLocation().pathname;
    return null;
};
/** The current route of the app rendered by `renderDriveApp`, as `/trash`. */
export const currentAppPath = () => appPath;

/**
 * Renders the Drive web app (`MainContainer`, below login and account bootstrap) at `url`, with My files served from
 * `volume` (same shape as the e2e `volumeConfig`). Photos default to an empty root. Feature flags are off by default. Returns the fake Drive client,
 * to stub calls or check them, and the user, author of every node. The downloads fixture controls file downloads.
 * `sharedWithMe`: what other users share with the user. `featureFlags`: the feature flags turned on.
 * `availableSpace`: the bytes the user can still upload, unlimited by default.
 */
export const renderDriveApp = async ({
    url = '/',
    volume = {},
    photos: photosConfig,
    sharedWithMe = {},
    featureFlags = [],
    availableSpace,
}: {
    url?: string;
    volume?: FakeVolumeConfig;
    photos?: FakePhotosConfig;
    sharedWithMe?: Record<string, FakeSharedWithMeItem>;
    featureFlags?: string[];
    availableSpace?: number;
} = {}) => {
    useContextMenuStore.setState(useContextMenuStore.getInitialState());

    const user = buildUser();
    const fakeVolume = createFakeDriveVolume(volume, { author: user.Email, availableSpace });
    const { drive, root, downloads } = fakeVolume;
    const photos = photosConfig ? createFakePhotosVolume(photosConfig, { author: user.Email }) : fakeVolume.photos;
    serveSharedWithMe({ drive, photos }, sharedWithMe, { invitee: user.Email });

    // App.tsx does this once the user and the Drive settings are loaded.
    // The Photos filters: the user has not picked any, so the backend's default, every tag.
    useUserSettingsStore.getState().initialize(user, {
        UserSettings: { ...DEFAULT_USER_SETTINGS, PhotoTags: null },
        Defaults: {
            RevisionRetentionDays: DEFAULT_USER_SETTINGS.RevisionRetentionDays,
            PhotoTags: [
                PhotoTag.Favorites,
                PhotoTag.Screenshots,
                PhotoTag.Videos,
                PhotoTag.LivePhotos,
                PhotoTag.MotionPhotos,
                PhotoTag.Selfies,
                PhotoTag.Portraits,
                PhotoTag.Bursts,
                PhotoTag.Panoramas,
                PhotoTag.Raw,
            ],
        },
    });
    seedLegacyDefaultShare(root, user.Email);

    // Use the supplied feature flags without starting the client or making requests.
    const unleashClient = new UnleashClient({
        url: 'https://unleash.example.com',
        clientKey: 'test',
        appName: 'drive',
        disableRefresh: true,
        disableMetrics: true,
        // With an empty bootstrap Unleash otherwise restores flags from the preceding browser test.
        storageProvider: { get: async () => undefined, save: async () => {} },
        bootstrap: featureFlags.map((name) => ({
            name,
            enabled: true,
            variant: { name: 'disabled', enabled: false },
            impressionData: false,
        })),
    });
    featureFlagStore.getState().setClient(unleashClient);

    // A real user key: search wraps its index key with it.
    userKeys ??= setupCryptoProxyForTesting().then(() => generateKeys());
    const { privateKeys, publicKeys } = await userKeys;

    // Same root element as app.ejs: its styles give the app the full page height.
    const appRoot = document.body.appendChild(document.createElement('div'));
    appRoot.className = 'app-root';

    const view = renderWithDrive(
        // Same tree as App.tsx below the bootstrap. Store, authentication, router, event manager and API come from the
        // test providers.
        <ProtonApp config={config}>
            <ApiContext.Provider value={api}>
                <UnleashFlagProviderWithToolbar unleashClient={unleashClient}>
                    <CompatRouter>
                        <RecordAppPath />
                        <DrawerProvider defaultShowDrawerSidebar={false}>
                            <StandardPrivateApp noModals>
                                <MainContainer />
                            </StandardPrivateApp>
                        </DrawerProvider>
                    </CompatRouter>
                </UnleashFlagProviderWithToolbar>
            </ApiContext.Provider>
        </ProtonApp>,
        {
            drive,
            photos,
            initialUrl: url,
            container: appRoot,
            preloadedState: {
                user: loaded(user),
                userKeys: loaded([{ ID: 'user-key', privateKey: privateKeys[0], publicKey: publicKeys[0] }]),
                // The shell reads these and falls back to its defaults for missing ones. Add a setting when a test needs one.
                userSettings: loaded({ Density: DENSITY.COMFORTABLE } as UserSettings),
            },
        }
    );
    return { ...view, drive, photos, root, user, downloads };
};
