// noinspection ExceptionCaughtLocallyJS
import { decode as msgpackDecode, encode as msgpackEncode } from '@msgpack/msgpack';
import { generateAndImportKey } from '@protontech/crypto/subtle/aesGcm.ts';
import stableStringify from 'json-stable-stringify';
import isNil from 'lodash/isNil';
import isObject from 'lodash/isObject';

import { MAX_SERIALIZED_ASSET_BYTES } from './constants';
import {
    base64ToSpaceKey,
    cryptoKeyToBase64,
    decryptString,
    decryptUint8Array,
    encryptString,
    encryptUint8Array,
    unwrapAesKeyWithMasterKeys,
    wrapAesKey,
} from './crypto';
import type { AesGcmCryptoKey, AesKwCryptoKey } from './crypto/types';
import type { LumoUserSettings } from './redux/slices/lumoUserSettings';
import type { SerializedUserSettings, UserSettingsToApi } from './remote/types';
import type {
    AdString,
    Attachment,
    AttachmentPub,
    Conversation,
    ConversationPub,
    Encrypted,
    EncryptedData,
    Message,
    MessagePriv,
    MessagePub,
    ProjectSpacePriv,
    ScheduleSpacePriv,
    SerializedAttachment,
    SerializedConversation,
    SerializedMessage,
    SerializedSpace,
    ShallowAttachment,
    Space,
    SpaceKeyClear,
    SpaceKeyEnc,
    SpacePriv,
    SpacePub,
} from './types';
import {
    SpaceType,
    cleanSpace,
    getAttachmentPub,
    getConversationPub,
    getMessagePriv,
    getMessagePub,
    getSpaceDek,
    getSpacePub,
    isAttachmentPriv,
    isConversationPriv,
    isEmptyMessagePriv,
    isMessagePriv,
    isShallowAttachment,
    isSpaceType,
    splitAttachment,
    splitConversation,
    splitSpace,
} from './types';
import { objectMapV } from './util/objects';
import { safeLogger } from './util/safeLogger';

const APP_NAME = 'lumo';

// Warning: It is critical to always get the same AD for the same space.
// This has consequences in terms of backward compatibility: if you
// change this logic, this might make older spaces unreadable,
// because the AD won't match anymore during decryption.
function getSpaceAd(space: Pick<SpacePub, 'id'>): AdString {
    const { id } = space;

    const _adString = stableStringify({
        app: APP_NAME,
        type: 'space',
        id,
    });
    if (!_adString) throw new Error('Could not get AD for space');
    return _adString;
}

// Warning: It is critical to always get the same AD for the same conversation.
// This has consequences in terms of backward compatibility: if you
// change this logic, this might make older conversations unreadable,
// because the AD won't match anymore during decryption.
function getConversationAd(conversation: ConversationPub): AdString {
    const { id, spaceId } = conversation;

    const _adString = stableStringify({
        app: APP_NAME,
        type: 'conversation',
        id,
        spaceId,
    });
    if (!_adString) throw new Error('Could not get AD for conversation');
    return _adString;
}

// Warning: It is critical to always get the same AD for the same message.
// This has consequences in terms of backward compatibility: if you
// change this logic, this might make older messages unreadable,
// because the AD won't match anymore during decryption.
function getMessageAd(message: MessagePub): AdString {
    const { id, role, parentId, conversationId } = message;

    const _adString = stableStringify({
        app: APP_NAME,
        type: 'message',
        id,
        role,
        parentId,
        conversationId,
    });
    if (!_adString) throw new Error('Could not get AD for message');
    return _adString;
}

function getAttachmentAd(attachment: AttachmentPub): AdString {
    const { id } = attachment;

    const _adString = stableStringify({
        app: APP_NAME,
        type: 'attachment',
        id,
    });
    if (!_adString) throw new Error('Could not get AD for attachment');
    return _adString;
}

// Warning: It is critical to always get the same AD for the same user settings.
// This has consequences in terms of backward compatibility: if you
// change this logic, this might make older user settings unreadable,
// because the AD won't match anymore during decryption.
function getUserSettingsAd(): AdString {
    const _adString = stableStringify({
        app: APP_NAME,
        type: 'user-settings',
    });
    if (!_adString) throw new Error('Could not get AD for user settings');
    return _adString;
}

export type MasterKeyContext = {
    primary: AesKwCryptoKey;
    legacy: AesKwCryptoKey[];
};

export type DeserializeSpaceResult = {
    space: Space | null | undefined;
    needsMasterKeyMigration: boolean;
};

export async function serializeSpace(space: Space, masterKey: AesKwCryptoKey): Promise<SerializedSpace> {
    const { spacePriv, spacePub, spaceKeyClear } = splitSpace(space);

    const spaceKeyBase64 = spaceKeyClear.spaceKey;
    const spaceKey = await base64ToSpaceKey(spaceKeyBase64, true);
    const spaceKeyWrappedBytes = await wrapAesKey(spaceKey, masterKey);
    const spaceKeyWrappedBase64 = spaceKeyWrappedBytes.toBase64();
    const spaceKeyEnc: SpaceKeyEnc = { wrappedSpaceKey: spaceKeyWrappedBase64 };

    const spacePrivJson = JSON.stringify({
        ...spacePriv,
        ...(space.spaceType === SpaceType.Project && {
            /** @deprecated Remove once the API persists and returns the public SpaceType field. */
            isProject: true,
        }),
    });
    const spaceDek = await getSpaceDek(spaceKeyClear);
    const ad = getSpaceAd(space);
    const spacePrivJsonEncrypted = await encryptString(spacePrivJson, spaceDek, ad);

    return {
        ...spacePub,
        ...spaceKeyEnc,
        encrypted: spacePrivJsonEncrypted,
    };
}

export async function deserializeSpace(
    serializedSpace: Omit<SerializedSpace, 'spaceType'> & { spaceType?: SpaceType },
    masterKey: AesKwCryptoKey
): Promise<Space | null | undefined> {
    const { space } = await deserializeSpaceWithMasterKeys(serializedSpace, { primary: masterKey, legacy: [] });
    return space;
}

/**
 * Infer {@link SpaceType} from decrypted private JSON when the record has no specific public `spaceType`.
 * First match wins: `schedule` → Schedule, `isProject === true` → Project, else Simple.
 */
const getInferredType = (spacePriv: SpacePriv): SpaceType => {
    const space = spacePriv as ProjectSpacePriv & Partial<ScheduleSpacePriv> & { isProject?: boolean };
    return space.schedule ? SpaceType.Schedule : space.isProject === true ? SpaceType.Project : SpaceType.Default;
};

export async function deserializeSpaceWithMasterKeys(
    serializedSpace: Omit<SerializedSpace, 'spaceType'> & { spaceType?: SpaceType },
    masterKeys: MasterKeyContext
): Promise<DeserializeSpaceResult> {
    try {
        const { encrypted, deleted } = serializedSpace;

        if (deleted === true) {
            return { space: null, needsMasterKeyMigration: false };
        }

        const spaceKeyWrappedBase64 = serializedSpace.wrappedSpaceKey;
        if (!spaceKeyWrappedBase64) {
            throw new Error(`Space ${serializedSpace.id} has no wrappedSpaceKey but is not deleted`);
        }

        const spaceKeyWrappedBytes = Uint8Array.fromBase64(spaceKeyWrappedBase64);
        const { key: spaceKey, usedPrimaryMasterKey } = await unwrapAesKeyWithMasterKeys(
            spaceKeyWrappedBytes,
            masterKeys.primary,
            masterKeys.legacy,
            true
        );
        const spaceKeyClear: SpaceKeyClear = { spaceKey: await cryptoKeyToBase64(spaceKey.encryptKey) };

        const ad = getSpaceAd(serializedSpace);
        const spaceDek = await getSpaceDek(spaceKeyClear);
        if (!spaceDek) {
            return { space: undefined, needsMasterKeyMigration: false };
        }
        const parsedSpacePriv = encrypted ? JSON.parse(await decryptString(encrypted, spaceDek, ad)) : {};
        if (typeof parsedSpacePriv !== 'object' || parsedSpacePriv === null || Array.isArray(parsedSpacePriv)) {
            throw new Error('Invalid space data');
        }

        // Legacy space records (IndexedDB or API) may omit public `spaceType`, or carry Default because the API backfills
        // it for records created before the field existed. In both cases use the decrypted private JSON to infer the
        // type, so legacy projects and schedules (`isProject` / `schedule` markers) keep their type.
        // Also strip `isProject` from the in-memory space. Serialize may write it back for backends that still expect it;
        // deserialize does not rewrite storage.
        const { isProject, ...spacePriv } = parsedSpacePriv as ProjectSpacePriv &
            Partial<ScheduleSpacePriv> & { isProject?: boolean };
        const publicSpaceType = serializedSpace.spaceType;
        const spaceType =
            publicSpaceType === undefined || publicSpaceType === null || publicSpaceType === SpaceType.Default
                ? getInferredType(parsedSpacePriv)
                : publicSpaceType;
        if (!isSpaceType(spaceType)) throw new Error('Unsupported space type');
        const spacePub = getSpacePub({ ...serializedSpace, spaceType });
        return {
            space: cleanSpace({
                ...spacePub,
                ...spaceKeyClear,
                ...spacePriv,
            } as Space),
            needsMasterKeyMigration: !usedPrimaryMasterKey,
        };
    } catch (e) {
        safeLogger.warn(`Cannot deserialize space ${serializedSpace.id}: `, e);
        return { space: null, needsMasterKeyMigration: false };
    }
}

export async function serializeConversation(
    conversation: Conversation,
    spaceDek: AesGcmCryptoKey
): Promise<SerializedConversation> {
    const conversationAd = getConversationAd(conversation);
    const { conversationPriv, conversationPub } = splitConversation(conversation);
    const conversationPrivJson = JSON.stringify(conversationPriv);
    const conversationPrivJsonEncrypted = await encryptString(conversationPrivJson, spaceDek, conversationAd);

    return {
        ...conversationPub,
        encrypted: conversationPrivJsonEncrypted,
    };
}

export async function deserializeConversation(
    serializedConversation: SerializedConversation,
    spaceDek: AesGcmCryptoKey
): Promise<Conversation | null> {
    try {
        const conversationPub = getConversationPub(serializedConversation);
        const ad = getConversationAd(serializedConversation);
        const conversationPrivJson = await decryptString(serializedConversation.encrypted, spaceDek, ad);
        const conversationPriv = JSON.parse(conversationPrivJson);
        // Native clients can store an untitled conversation as null. Web uses an empty string.
        if (conversationPriv?.title === null) {
            conversationPriv.title = '';
        }
        if (!isConversationPriv(conversationPriv)) {
            throw new Error('Deserialized object is not a ConversationPriv');
        }
        return {
            ...conversationPub,
            ...conversationPriv,
        };
    } catch (e) {
        safeLogger.warn(`Cannot deserialize conversation ${serializedConversation.id}:`, e);
        return null;
    }
}

export async function serializeMessage(message: Message, spaceDek: AesGcmCryptoKey): Promise<SerializedMessage | null> {
    try {
        const ad = getMessageAd(message);
        const { context, ...messagePriv } = getMessagePriv(message);
        const messagePub = getMessagePub(message);
        let encrypted: EncryptedData | undefined = undefined;
        if (!isEmptyMessagePriv(messagePriv)) {
            const messagePrivJson = JSON.stringify(messagePriv);
            encrypted = await encryptString(messagePrivJson, spaceDek, ad);
        }

        return {
            ...messagePub,
            encrypted,
        };
    } catch (e) {
        safeLogger.warn(`Cannot serialize message ${message.id}:`, e);
        return null;
    }
}

export async function deserializeMessage(
    serializedMessage: SerializedMessage,
    spaceDek: AesGcmCryptoKey
): Promise<Message | null> {
    try {
        const messagePub = getMessagePub(serializedMessage);
        const ad = getMessageAd(serializedMessage);
        const { encrypted } = serializedMessage;
        let messagePriv: MessagePriv = {};
        if (encrypted !== undefined) {
            const messagePrivJson = await decryptString(encrypted, spaceDek, ad);
            const parsed = JSON.parse(messagePrivJson);

            // Filter out invalid attachments instead of failing the entire message
            // This can happen when attachments have unexpected fields from newer clients
            if (parsed.attachments && Array.isArray(parsed.attachments)) {
                const validAttachments: ShallowAttachment[] = [];
                for (const att of parsed.attachments) {
                    if (isShallowAttachment(att)) {
                        validAttachments.push(att);
                    } else {
                        // Log the issue but don't fail - attachment may have extra fields
                        safeLogger.warn(
                            `deserializeMessage: Invalid attachment in message ${serializedMessage.id}, attempting recovery`,
                            { attachmentId: att?.id, hasData: !!att?.data, hasMarkdown: !!att?.markdown }
                        );
                        // Try to recover by removing data, markdown and imagePreview if they exist
                        if (att && typeof att === 'object' && att.id && att.uploadedAt) {
                            const { data, markdown, imagePreview, pageImages, ...shallowAtt } = att;
                            if (isShallowAttachment(shallowAtt)) {
                                validAttachments.push(shallowAtt);
                            }
                        }
                    }
                }
                parsed.attachments = validAttachments.length > 0 ? validAttachments : undefined;
            }

            messagePriv = parsed;
            // Re-validate after fixing attachments
            if (!isMessagePriv(messagePriv)) {
                throw new Error('Deserialized object is not a MessagePriv');
            }
        }
        return {
            ...messagePub,
            ...messagePriv,
        };
    } catch (e) {
        safeLogger.warn(`Cannot deserialize message ${serializedMessage.id}:`, e);
        return null;
    }
}

export async function serializeAttachment(
    attachment: Attachment,
    spaceDek: AesGcmCryptoKey
): Promise<SerializedAttachment | null> {
    try {
        const ad = getAttachmentAd(attachment);
        // `splitAttachment` leaves out the in-memory `pageImages`: they are never persisted.
        const { attachmentPriv, attachmentPub } = splitAttachment(attachment);
        const { processing, ...attachmentPubRest } = attachmentPub;

        // We copy some metadata from Pub to Priv, because SQL does not have the columns to store them,
        // so we have to cram it in the encrypted payload.
        const { mimeType, rawBytes, autoRetrieved, driveNodeId, relevanceScore, isChunk, chunkTitle } = attachmentPub;
        const privPlus = {
            ...attachmentPriv,
            mimeType,
            rawBytes,
            autoRetrieved,
            driveNodeId,
            relevanceScore,
            isChunk,
            chunkTitle,
        };

        const packed = msgpackEncode(privPlus) as Uint8Array<ArrayBuffer>;
        // Fail here, with a clear reason, rather than on an upload the backend is certain to reject.
        if (packed.byteLength > MAX_SERIALIZED_ASSET_BYTES) {
            throw new Error(
                `payload of ${packed.byteLength} bytes exceeds the ${MAX_SERIALIZED_ASSET_BYTES} byte limit`
            );
        }
        const encrypted: EncryptedData = await encryptUint8Array(packed, spaceDek, ad);
        return {
            ...attachmentPubRest,
            encrypted,
        };
    } catch (e) {
        safeLogger.warn(`Cannot serialize attachment ${attachment.id}:`, e);
        return null;
    }
}

export async function deserializeFilledAttachment(
    serializedAttachment: SerializedAttachment & Encrypted,
    spaceDek: AesGcmCryptoKey
): Promise<Attachment | null> {
    // the wrapper guarantees you meant to pass an attachment whose "encrypted" is set.
    return deserializeAttachment(serializedAttachment, spaceDek);
}

export async function deserializeAttachment(
    serializedAttachment: SerializedAttachment,
    spaceDek: AesGcmCryptoKey
): Promise<Attachment | null> {
    try {
        const attachmentPub = getAttachmentPub(serializedAttachment);
        const ad = getAttachmentAd(serializedAttachment);
        const { encrypted } = serializedAttachment;
        if (encrypted === undefined) {
            console.log(`not deserializing ${serializedAttachment.id}: attachment is shallow (has no encrypted data)`);
            return null;
        }
        const packed = await decryptUint8Array(encrypted, spaceDek, ad);
        const decodedWithNulls = msgpackDecode(packed);
        if (!isObject(decodedWithNulls)) {
            throw new Error('Deserialized data is not an object');
        }
        // msgpack can turn undefined into nulls, we revert that
        const decoded = objectMapV(decodedWithNulls, (v) => (v === null ? undefined : v));
        if (!isAttachmentPriv(decoded)) {
            throw new Error('Deserialized object is not an AttachmentPriv');
        }
        // We copy some metadata from priv to pub, because SQL has nowhere to store them.
        // See analogous comment in `serializeAttachment()`.
        const mimeType = (decoded as { mimeType?: unknown }).mimeType;
        const rawBytes = (decoded as { rawBytes?: unknown }).rawBytes;
        const autoRetrieved = (decoded as { autoRetrieved?: unknown }).autoRetrieved;
        const driveNodeId = (decoded as { driveNodeId?: unknown }).driveNodeId;
        const relevanceScore = (decoded as { relevanceScore?: unknown }).relevanceScore;
        const isChunk = (decoded as { isChunk?: unknown }).isChunk;
        const chunkTitle = (decoded as { chunkTitle?: unknown }).chunkTitle;
        return {
            ...attachmentPub,
            ...decoded,
            ...(mimeType && typeof mimeType === 'string' ? { mimeType } : {}),
            ...(!isNil(rawBytes) && typeof rawBytes === 'number' && Number.isInteger(rawBytes) ? { rawBytes } : {}),
            ...(typeof autoRetrieved === 'boolean' ? { autoRetrieved } : {}),
            ...(typeof driveNodeId === 'string' ? { driveNodeId } : {}),
            ...(typeof relevanceScore === 'number' ? { relevanceScore } : {}),
            ...(typeof isChunk === 'boolean' ? { isChunk } : {}),
            ...(typeof chunkTitle === 'string' ? { chunkTitle } : {}),
        };
    } catch (e) {
        safeLogger.warn(`Cannot deserialize attachment ${serializedAttachment.id}:`, e);
        return null;
    }
}

export async function serializeUserSettings(
    userSettings: LumoUserSettings,
    masterKey: AesKwCryptoKey
): Promise<UserSettingsToApi> {
    // Create a data encryption key for user settings (similar to space DEK)
    const userSettingsDek = await generateAndImportKey();

    // Wrap the DEK with the master key
    const wrappedKey = await wrapAesKey({ type: 'AesGcmCryptoKey', encryptKey: userSettingsDek }, masterKey);
    const wrappedKeyBase64 = wrappedKey.toBase64();

    // Serialize user settings to JSON
    const userSettingsJson = JSON.stringify(userSettings);

    // Encrypt the user settings data
    const ad = getUserSettingsAd();
    const encrypted = await encryptString(
        userSettingsJson,
        { type: 'AesGcmCryptoKey', encryptKey: userSettingsDek },
        ad
    );

    // Combine wrapped key and encrypted data
    const combined = {
        wrappedKey: wrappedKeyBase64,
        encrypted,
    };

    return {
        UserSettingsTag: crypto.randomUUID(), // Unique tag for user settings
        Encrypted: (msgpackEncode(combined) as Uint8Array<ArrayBuffer>).toBase64(),
    };
}

export type DeserializeUserSettingsResult = {
    userSettings: LumoUserSettings | null;
    needsMasterKeyMigration: boolean;
};

export async function deserializeUserSettings(
    serializedUserSettings: SerializedUserSettings,
    masterKey: AesKwCryptoKey
): Promise<LumoUserSettings | null> {
    const { userSettings } = await deserializeUserSettingsWithMasterKeys(serializedUserSettings, {
        primary: masterKey,
        legacy: [],
    });
    return userSettings;
}

export async function deserializeUserSettingsWithMasterKeys(
    serializedUserSettings: SerializedUserSettings,
    masterKeys: MasterKeyContext
): Promise<DeserializeUserSettingsResult> {
    try {
        const combinedBytes = Uint8Array.fromBase64(serializedUserSettings.encrypted);
        const combined = msgpackDecode(combinedBytes) as {
            wrappedKey: string;
            encrypted: EncryptedData;
        };

        const wrappedKeyBytes = Uint8Array.fromBase64(combined.wrappedKey);
        const { key: userSettingsDek, usedPrimaryMasterKey } = await unwrapAesKeyWithMasterKeys(
            wrappedKeyBytes,
            masterKeys.primary,
            masterKeys.legacy
        );

        const ad = getUserSettingsAd();
        const userSettingsJson = await decryptString(combined.encrypted, userSettingsDek, ad);

        return {
            userSettings: JSON.parse(userSettingsJson) as LumoUserSettings,
            needsMasterKeyMigration: !usedPrimaryMasterKey,
        };
    } catch (error) {
        safeLogger.warn('Failed to deserialize user settings:', error);
        return { userSettings: null, needsMasterKeyMigration: false };
    }
}
