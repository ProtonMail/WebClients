import type {
    Logger,
    OpenPGPCrypto,
    ProtonDriveAccount,
    ProtonDriveClientContructorParameters,
    ProtonDriveHTTPClient,
    ProtonDriveTelemetry,
} from '@protontech/drive-sdk';
import { MemoryCache, ProtonDriveClient } from '@protontech/drive-sdk';
import type { SRPModule } from '@protontech/drive-sdk/dist/crypto';

import { ProtonDrivePhotosClient } from '../../../sdk';

const unreachable = (dependency: string) => (): never => {
    throw new Error(`${dependency} was reached in a test: stub the client method the test needs on the fake client`);
};

const httpClient: ProtonDriveHTTPClient = {
    fetchJson: unreachable('httpClient.fetchJson'),
    fetchBlob: unreachable('httpClient.fetchBlob'),
};

const account: ProtonDriveAccount = {
    getOwnPrimaryAddress: unreachable('account.getOwnPrimaryAddress'),
    getOwnAddresses: unreachable('account.getOwnAddresses'),
    getOwnAddress: unreachable('account.getOwnAddress'),
    hasProtonAccount: unreachable('account.hasProtonAccount'),
    getPublicKeys: unreachable('account.getPublicKeys'),
};

const srpModule: SRPModule = {
    getSrp: unreachable('srpModule.getSrp'),
    getSrpVerifier: unreachable('srpModule.getSrpVerifier'),
    computeKeyPassword: unreachable('srpModule.computeKeyPassword'),
    generateKeySalt: unreachable('srpModule.generateKeySalt'),
};

const openPGPCryptoModule: OpenPGPCrypto = {
    generatePassphrase: unreachable('openPGPCryptoModule.generatePassphrase'),
    generateSessionKey: unreachable('openPGPCryptoModule.generateSessionKey'),
    encryptSessionKey: unreachable('openPGPCryptoModule.encryptSessionKey'),
    encryptSessionKeyWithPassword: unreachable('openPGPCryptoModule.encryptSessionKeyWithPassword'),
    generateKey: unreachable('openPGPCryptoModule.generateKey'),
    encryptArmored: unreachable('openPGPCryptoModule.encryptArmored'),
    encryptAndSign: unreachable('openPGPCryptoModule.encryptAndSign'),
    encryptAndSignArmored: unreachable('openPGPCryptoModule.encryptAndSignArmored'),
    encryptAndSignDetached: unreachable('openPGPCryptoModule.encryptAndSignDetached'),
    encryptAndSignDetachedArmored: unreachable('openPGPCryptoModule.encryptAndSignDetachedArmored'),
    sign: unreachable('openPGPCryptoModule.sign'),
    signArmored: unreachable('openPGPCryptoModule.signArmored'),
    verify: unreachable('openPGPCryptoModule.verify'),
    verifyArmored: unreachable('openPGPCryptoModule.verifyArmored'),
    decryptSessionKey: unreachable('openPGPCryptoModule.decryptSessionKey'),
    decryptArmoredSessionKey: unreachable('openPGPCryptoModule.decryptArmoredSessionKey'),
    decryptKey: unreachable('openPGPCryptoModule.decryptKey'),
    decryptAndVerify: unreachable('openPGPCryptoModule.decryptAndVerify'),
    decryptAndVerifyDetached: unreachable('openPGPCryptoModule.decryptAndVerifyDetached'),
    decryptArmored: unreachable('openPGPCryptoModule.decryptArmored'),
    decryptArmoredAndVerify: unreachable('openPGPCryptoModule.decryptArmoredAndVerify'),
    decryptArmoredAndVerifyDetached: unreachable('openPGPCryptoModule.decryptArmoredAndVerifyDetached'),
    decryptArmoredWithPassword: unreachable('openPGPCryptoModule.decryptArmoredWithPassword'),
};

const silentLogger: Logger = {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
};

// Passed explicitly: the SDK default telemetry logs to the console.
const telemetry: ProtonDriveTelemetry = {
    getLogger: () => silentLogger,
    recordMetric: () => {},
};

const createUnreachableDependencies = (): ProtonDriveClientContructorParameters => ({
    httpClient,
    account,
    srpModule,
    openPGPCryptoModule,
    telemetry,
    entitiesCache: new MemoryCache<string>(),
    cryptoCache: new MemoryCache(),
});

/**
 * A real `ProtonDriveClient` whose network, account and crypto throw when reached.
 * Stub what a test needs on the instance: `drive.getNode = async () => ...`.
 */
export class FakeDriveClient extends ProtonDriveClient {
    constructor() {
        super(createUnreachableDependencies());
    }
}

// Same as `FakeDriveClient`, for Photos.
export class FakeDrivePhotosClient extends ProtonDrivePhotosClient {
    constructor() {
        super(createUnreachableDependencies());
    }
}
