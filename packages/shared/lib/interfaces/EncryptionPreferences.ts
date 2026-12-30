import type { PublicKeyReference } from '@protontech/crypto';

import type { API_KEY_SOURCE, MIME_TYPES, PGP_SCHEMES } from '../constants';
import type { FetchedSignedKeyList } from './SignedKeyList';

export interface ApiAddressKey {
    PublicKey: string;
    Flags: number;
    Source: API_KEY_SOURCE;
    Primary: 1 | 0;
}

export interface GetAllPublicKeysResponse {
    Address: {
        Keys: ApiAddressKey[];
        SignedKeyList: FetchedSignedKeyList | null;
    };
    CatchAll:
        | {
              Keys: ApiAddressKey[];
              SignedKeyList: FetchedSignedKeyList | null;
          }
        | undefined;
    Unverified: {
        Keys: ApiAddressKey[];
    };
    ProtonMX: boolean;
    Warnings: string[];
}

export type MimeTypeVcard = MIME_TYPES.PLAINTEXT;

export interface PinnedKeysConfig {
    pinnedKeys: PublicKeyReference[];
    encryptToPinned?: boolean;
    encryptToUntrusted?: boolean;
    sign?: boolean;
    scheme?: PGP_SCHEMES;
    mimeType?: MimeTypeVcard;
    error?: Error;
    isContact: boolean;
    isContactSignatureVerified?: boolean;
    contactSignatureTimestamp?: Date;
}
