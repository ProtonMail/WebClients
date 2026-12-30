import type { PublicKeyReference } from '@protontech/crypto';

import type { MIME_TYPES } from '../../constants';
import type { PACKAGE_TYPE } from '../../mail/mailSettings';
import type { SimpleMap } from '../utils';

export interface Packets {
    Filename: string;
    MIMEType: MIME_TYPES;
    FileSize: number;
    Inline: boolean;
    signature?: Uint8Array<ArrayBuffer>;
    Preview: Uint8Array<ArrayBuffer> | string;
    keys: Uint8Array<ArrayBuffer>;
    data: Uint8Array<ArrayBuffer>;
}

export interface Package {
    Flags?: number;
    Addresses?: { [email: string]: Package };
    MIMEType?: MIME_TYPES;
    Body?: string | Uint8Array<ArrayBuffer>;
    BodyKey?: any;
    BodyKeyPacket?: string;
    Type?: PACKAGE_TYPE | 0;
    PublicKey?: PublicKeyReference;
    AttachmentKeys?: { [AttachmentID: string]: { Key: string; Algorithm: string } };
    AttachmentKeyPackets?: { [AttachmentID: string]: string };
}

export interface PackageDirect {
    Addresses?: SimpleMap<PackageDirect>;
    MIMEType?: MIME_TYPES;
    Body?: string;
    BodyKey?: any;
    BodyKeyPacket?: string;
    Type?: PACKAGE_TYPE | 0;
    PublicKey?: PublicKeyReference;
    Token?: string;
    EncToken?: string;
    Auth?: {
        Version: number;
        ModulusID: string;
        Salt: string;
        Verifier: string;
    };
    PasswordHint?: string;
    Signature?: number;
    AttachmentKeys?: { Key: string; Algorithm: string }[];
    AttachmentKeyPackets?: string[];
}

export interface AttachmentDirect {
    Filename: string;
    MIMEType: MIME_TYPES;
    ContentID?: string;
    Contents: string;
    Headers?: any;
}

export type PackageStatus = {
    [key in MIME_TYPES]?: boolean;
};

export type Packages = {
    [key in MIME_TYPES]?: Package;
};
