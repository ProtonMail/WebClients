import type { PrivateKeyReference, PublicKeyReference } from '@protontech/crypto';
import { CryptoProxy } from '@protontech/crypto';

import { AES256, EVENT_ACTIONS } from '@proton/shared/lib/constants';
import { generateRandomBytes, getSHA256Base64String, xorEncryptDecrypt } from '@proton/shared/lib/helpers/crypto';
import type {
    CalendarUrlEventManager,
    CalendarUrlEventManagerCreate,
    CalendarUrlEventManagerDelete,
    CalendarUrlEventManagerUpdate,
} from '@proton/shared/lib/interfaces/calendar/EventManager';
import type { CalendarLink, CalendarUrl } from '@proton/shared/lib/interfaces/calendar/Link';
import { ACCESS_LEVEL } from '@proton/shared/lib/interfaces/calendar/Link';
import type { Nullable } from '@proton/shared/lib/interfaces/utils';

export const getIsCalendarUrlEventManagerDelete = (
    event: CalendarUrlEventManager
): event is CalendarUrlEventManagerDelete => {
    return event.Action === EVENT_ACTIONS.DELETE;
};
export const getIsCalendarUrlEventManagerCreate = (
    event: CalendarUrlEventManager
): event is CalendarUrlEventManagerCreate => {
    return event.Action === EVENT_ACTIONS.CREATE;
};
export const getIsCalendarUrlEventManagerUpdate = (
    event: CalendarUrlEventManager
): event is CalendarUrlEventManagerUpdate => {
    return event.Action === EVENT_ACTIONS.UPDATE;
};

const decryptPurpose = async ({
    encryptedPurpose,
    privateKeys,
}: {
    encryptedPurpose: string;
    privateKeys: PrivateKeyReference[];
}) =>
    (
        await CryptoProxy.decryptMessage({
            armoredMessage: encryptedPurpose,
            decryptionKeys: privateKeys,
        })
    ).data;

export const generateEncryptedPurpose = async ({
    purpose,
    publicKey,
}: {
    purpose: string;
    publicKey: PublicKeyReference;
}) => {
    return (
        await CryptoProxy.encryptMessage({ textData: purpose, stripTrailingSpaces: true, encryptionKeys: publicKey })
    ).message;
};
const generateEncryptedPassphrase = ({
    passphraseKey,
    passphrase,
}: {
    passphraseKey: Uint8Array<ArrayBuffer>;
    passphrase: string;
}) => xorEncryptDecrypt({ key: passphraseKey, data: Uint8Array.fromBase64(passphrase) }).toBase64();

const generateCacheKey = () => generateRandomBytes(16).toBase64({ alphabet: 'base64url' });

const generateCacheKeySalt = () => generateRandomBytes(8).toBase64();

const getCacheKeyHash = ({ cacheKey, cacheKeySalt }: { cacheKey: string; cacheKeySalt: string }) =>
    getSHA256Base64String(`${cacheKeySalt}${cacheKey}`);

const generateEncryptedCacheKey = async ({
    cacheKey,
    publicKeys,
}: {
    cacheKey: string;
    publicKeys: PublicKeyReference[];
}) =>
    (
        await CryptoProxy.encryptMessage({
            textData: cacheKey, // stripTrailingSpaces: false
            encryptionKeys: publicKeys,
        })
    ).message;

const decryptCacheKey = async ({
    encryptedCacheKey,
    privateKeys,
}: {
    encryptedCacheKey: string;
    privateKeys: PrivateKeyReference[];
}) =>
    (
        await CryptoProxy.decryptMessage({
            armoredMessage: encryptedCacheKey,
            decryptionKeys: privateKeys,
        })
    ).data;

const getPassphraseKey = ({
    encryptedPassphrase,
    calendarPassphrase,
}: {
    encryptedPassphrase: Nullable<string>;
    calendarPassphrase: string;
}) => {
    if (!encryptedPassphrase) {
        return null;
    }

    return xorEncryptDecrypt({
        key: Uint8Array.fromBase64(calendarPassphrase),
        data: Uint8Array.fromBase64(encryptedPassphrase),
    });
};

export const buildLink = ({
    urlID,
    accessLevel,
    passphraseKey,
    cacheKey,
}: {
    urlID: string;
    accessLevel: ACCESS_LEVEL;
    passphraseKey: Nullable<Uint8Array<ArrayBuffer>>;
    cacheKey: string;
}) => {
    // calendar.proton.me must be hardcoded here as using getAppHref would produce links that wouldn't work
    const baseURL = `https://calendar.proton.me/api/calendar/v1/url/${urlID}/calendar.ics`;
    const encodedCacheKey = encodeURIComponent(cacheKey);

    if (accessLevel === ACCESS_LEVEL.FULL && passphraseKey) {
        const encodedPassphraseKey = encodeURIComponent(passphraseKey.toBase64({ alphabet: 'base64url' }));

        return `${baseURL}?CacheKey=${encodedCacheKey}&PassphraseKey=${encodedPassphraseKey}`;
    }

    return `${baseURL}?CacheKey=${encodedCacheKey}`;
};

export const getCreatePublicLinkPayload = async ({
    accessLevel,
    publicKeys,
    passphrase,
    passphraseID,
    encryptedPurpose = null,
}: {
    accessLevel: ACCESS_LEVEL;
    publicKeys: PublicKeyReference[];
    passphrase: string;
    passphraseID: string;
    encryptedPurpose?: Nullable<string>;
}) => {
    const passphraseKey = await CryptoProxy.generateSessionKeyForAlgorithm(AES256);
    const encryptedPassphrase =
        accessLevel === ACCESS_LEVEL.FULL ? generateEncryptedPassphrase({ passphraseKey, passphrase }) : null;

    const cacheKeySalt = generateCacheKeySalt();
    const cacheKey = generateCacheKey();
    const cacheKeyHash = await getCacheKeyHash({ cacheKey, cacheKeySalt });
    const encryptedCacheKey = await generateEncryptedCacheKey({ cacheKey, publicKeys });

    return {
        payload: {
            AccessLevel: accessLevel,
            CacheKeySalt: cacheKeySalt,
            CacheKeyHash: cacheKeyHash,
            EncryptedPassphrase: encryptedPassphrase,
            EncryptedPurpose: encryptedPurpose,
            EncryptedCacheKey: encryptedCacheKey,
            PassphraseID: accessLevel === ACCESS_LEVEL.FULL ? passphraseID : null,
        },
        passphraseKey,
        cacheKey,
    };
};

export const transformLinkFromAPI = async ({
    calendarUrl,
    privateKeys,
    calendarPassphrase,
    onError,
}: {
    calendarUrl: CalendarUrl;
    privateKeys: PrivateKeyReference[];
    calendarPassphrase: string;
    onError: (e: Error) => void;
}): Promise<CalendarLink> => {
    const {
        EncryptedPurpose: encryptedPurpose,
        CalendarUrlID,
        AccessLevel,
        EncryptedCacheKey,
        EncryptedPassphrase,
    } = calendarUrl;
    let purpose = null;
    let link = '';

    if (encryptedPurpose) {
        try {
            purpose = await decryptPurpose({
                encryptedPurpose,
                privateKeys,
            });
        } catch (e: any) {
            onError(e);
            purpose = encryptedPurpose;
        }
    }

    try {
        const cacheKey = await decryptCacheKey({ encryptedCacheKey: EncryptedCacheKey, privateKeys });
        const passphraseKey = getPassphraseKey({ encryptedPassphrase: EncryptedPassphrase, calendarPassphrase });

        link = buildLink({
            urlID: CalendarUrlID,
            accessLevel: AccessLevel,
            passphraseKey,
            cacheKey,
        });
    } catch (e: any) {
        onError(e);
        link = `Error building link: ${e.message}`;
    }

    return {
        ...calendarUrl,
        purpose,
        link,
    };
};

export const transformLinksFromAPI = async ({
    calendarUrls,
    privateKeys,
    calendarPassphrase,
    onError,
}: {
    calendarUrls: CalendarUrl[];
    privateKeys: PrivateKeyReference[];
    calendarPassphrase: string;
    onError: (e: Error) => void;
}) => {
    return Promise.all(
        calendarUrls.map((calendarUrl) =>
            transformLinkFromAPI({
                calendarUrl,
                privateKeys,
                calendarPassphrase,
                onError,
            })
        )
    );
};
