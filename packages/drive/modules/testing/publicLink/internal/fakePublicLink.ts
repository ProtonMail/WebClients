import type {
    Logger,
    NodeEntity,
    NodeOrUid,
    ProtonDriveAccount,
    ProtonDriveClient,
    ProtonDriveHTTPClient,
    ProtonDriveTelemetry,
} from '@protontech/drive-sdk';
import { MemoryCache } from '@protontech/drive-sdk';
// Not in the SDK's public index: the public link client and its session. They are typed, so a change of their
// signature breaks the build of this fake, but they can change in any SDK release.
import type { OpenPGPCrypto, PrivateKey, SRPModule } from '@protontech/drive-sdk/dist/crypto';
import { DriveAPIService } from '@protontech/drive-sdk/dist/internal/apiService';
import { SDKEvents } from '@protontech/drive-sdk/dist/internal/sdkEvents';
import { SharingPublicLinkSession } from '@protontech/drive-sdk/dist/internal/sharingPublic/session';
import { SharingPublicSessionAPIService } from '@protontech/drive-sdk/dist/internal/sharingPublic/session/apiService';
import { ProtonDrivePublicLinkClient } from '@protontech/drive-sdk/dist/protonDrivePublicLinkClient';

import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import { type MemberRole, ValidationError } from '../../../../sdk';
import { createFakeFileDownloader } from './fakeFileDownloader';

// Any member of these throws when reached, like the dependencies of `FakeDriveClient`.
const unreachable = <T extends object>(dependency: string) =>
    new Proxy({} as T, {
        get: (_, member) => () => {
            throw new Error(`${dependency}.${String(member)} was reached in a test: serve it in the public link fake`);
        },
    });

const silentLogger: Logger = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} };
const telemetry: ProtonDriveTelemetry = { getLogger: () => silentLogger, recordMetric: () => {} };
const httpClient = unreachable<ProtonDriveHTTPClient>('httpClient');
const srpModule = unreachable<SRPModule>('srpModule');

/** A real `ProtonDrivePublicLinkClient` whose network, account and crypto throw when reached. */
class FakePublicLinkClient extends ProtonDrivePublicLinkClient {
    constructor({ token, role }: { token: string; role: MemberRole }) {
        const apiService = new DriveAPIService(telemetry, new SDKEvents(telemetry), httpClient, '', 'en');
        super({
            httpClient,
            account: unreachable<ProtonDriveAccount>('account'),
            openPGPCryptoModule: unreachable<OpenPGPCrypto>('openPGPCryptoModule'),
            srpModule,
            telemetry,
            url: `https://drive.proton.me/urls/${token}`,
            token,
            // Building needs a key: nothing reads it.
            publicShareKey: unreachable<PrivateKey>('publicShareKey'),
            publicSharePassphrase: '',
            shareUrlPassword: '',
            publicRootNodeUid: '',
            isAnonymousContext: true,
            publicRole: role,
            session: new SharingPublicLinkSession(
                new SharingPublicSessionAPIService(silentLogger, apiService),
                srpModule,
                token,
                ''
            ),
            entitiesCache: new MemoryCache<string>(),
            cryptoCache: new MemoryCache(),
        });
    }
}

const uidOf = (node: NodeOrUid) => (typeof node === 'string' ? node : node.uid);

/**
 * Serves the public link of the item `uid` (for example `volume~folder`) through `drive.experimental.getURLAccessInfo`
 * and `authURLAccess`, as the public page opens it. `drive` is the client of the page; the item is in the fake volume of
 * `owner`, `drive` by default. The link is the item's `share.shareUrl` (or the link created in the test), with its
 * custom password and role. No link or an expired one: the backend answers "does not exist". A wrong password fails as
 * the backend does.
 * The public link client serves the shared item, its children and their content from the owner's volume, with the
 * link's role: the shared item is the root, with no parent. Anything else throws: stub it
 * on `publicLink.client`.
 */
export const serveFakePublicLink = (
    drive: ProtonDriveClient,
    uid: string,
    { owner = drive }: { owner?: ProtonDriveClient } = {}
) => {
    const notFound = () => new ValidationError('This file or folder does not exist', API_CUSTOM_ERROR_CODES.NOT_FOUND);

    const openLink = async (url: string) => {
        const urlAccess = (await owner.getSharingInfo(uid))?.urlAccess;
        const expired = !!urlAccess?.expirationTime && urlAccess.expirationTime <= new Date();
        if (!urlAccess || expired) {
            throw notFound();
        }
        // Tests serve the page on the runner's origin, with the original token and generated password.
        const requested = new URL(url);
        const shared = new URL(urlAccess.url);
        if (requested.pathname !== shared.pathname || requested.hash !== shared.hash) {
            throw notFound();
        }
        return urlAccess;
    };

    let client: FakePublicLinkClient | undefined;

    // As the SDK: the link's role on every node, and the shared item is the root, with no parent.
    const asVisitor = async (node: NodeEntity, role: MemberRole): Promise<NodeEntity> => {
        if (node.uid === uid) {
            return { ...node, directRole: role, parentUid: undefined };
        }
        if (!node.parentUid) {
            throw new Error(`${uidOf(node)} is outside of the public link: not served by the fake`);
        }
        await asVisitor(await owner.getNode(node.parentUid), role);
        return { ...node, directRole: role };
    };

    const createClient = (role: MemberRole) => {
        const publicClient = new FakePublicLinkClient({ token: 'TOKEN', role });
        const getNode = async (node: NodeOrUid) => asVisitor(await owner.getNode(uidOf(node)), role);

        publicClient.experimental.getSessionInfo = () => ({ uid: 'public-session', accessToken: undefined });
        publicClient.getRootNode = () => getNode(uid);
        publicClient.getNode = getNode;
        publicClient.iterateNodes = async function* (uids) {
            for (const node of uids) {
                yield await getNode(node);
            }
        };
        publicClient.iterateFolderChildren = async function* (parent, filterOptions) {
            await getNode(parent);
            for await (const child of owner.iterateFolderChildren(uidOf(parent), filterOptions)) {
                yield { ...child, directRole: role };
            }
        };
        publicClient.iterateFolderChildrenNodeUids = async function* (parent, filterOptions) {
            for await (const node of publicClient.iterateFolderChildren(parent, filterOptions)) {
                yield node.uid;
            }
        };
        publicClient.iterateThumbnails = (uids, thumbnailType, signal) =>
            owner.iterateThumbnails(uids, thumbnailType, signal);
        publicClient.getFileDownloader = async (node) => createFakeFileDownloader(await getNode(node));
        return publicClient;
    };

    drive.experimental.getURLAccessInfo = async (url) => {
        const { customPassword } = await openLink(url);
        return { isCustomPasswordProtected: !!customPassword, isLegacy: false, vendorType: 0 };
    };
    drive.experimental.authURLAccess = async (url, password) => {
        const { customPassword, role } = await openLink(url);
        if (customPassword && password !== customPassword) {
            throw new ValidationError('Invalid SRP parameter', API_CUSTOM_ERROR_CODES.PERMISSION_DENIED);
        }
        client = createClient(role);
        return client;
    };

    return {
        /** The public link client the page got, once it opened the link. */
        get client() {
            if (!client) {
                throw new Error('The public link is not opened yet');
            }
            return client;
        },
    };
};
