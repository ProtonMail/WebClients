import { type AesGcmCryptoKey, decryptData, encryptData } from '@protontech/crypto/subtle/aesGcm.ts';
import type { ByteStreamReader, RemoteParticipant, Room } from 'livekit-client';
import { DataPacket_Kind } from 'livekit-client';

import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';
import type { WhiteboardChannel, WhiteboardEvent, WhiteboardTransport } from '@proton/meet/whiteboard/types';
import { WHITEBOARD_LIMITS } from '@proton/meet/whiteboard/types';
import { binaryStringToUint8Array, uint8ArrayToBinaryString } from '@proton/shared/lib/helpers/encoding';

import { PublishableDataTypes } from '../../types';
import type { MeetCoreClient } from '../../wasm/MeetCoreClient';
import { NEXT_KEY_TIMEOUT_MS, createWhiteboardKeyring } from './whiteboardKeyring';

const WHITEBOARD_ENVELOPE_VERSION = 1;
const MAX_EPOCHS_AHEAD = 2n;

const MAX_JSON_ESCAPED_CHARACTERS_PER_BYTE = '\\u00ff'.length;
const ENVELOPE_OVERHEAD_BYTES = 64 * 1024;
export const MAX_WHITEBOARD_ENVELOPE_BYTES =
    WHITEBOARD_LIMITS.maxSnapshotBytes * MAX_JSON_ESCAPED_CHARACTERS_PER_BYTE + ENVELOPE_OVERHEAD_BYTES;

interface WhiteboardEnvelope {
    type: PublishableDataTypes.Whiteboard;
    version: number;
    epoch: string;
    message: string;
}

const isWhiteboardEnvelope = (value: unknown): value is WhiteboardEnvelope => {
    const envelope = value as Partial<WhiteboardEnvelope> | null;
    return (
        envelope?.type === PublishableDataTypes.Whiteboard &&
        envelope.version === WHITEBOARD_ENVELOPE_VERSION &&
        typeof envelope.epoch === 'string' &&
        /^\d{1,20}$/.test(envelope.epoch) &&
        typeof envelope.message === 'string'
    );
};

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const getSenderBoundAdditionalData = (epoch: bigint, senderIdentity: string) =>
    textEncoder.encode(
        JSON.stringify([PublishableDataTypes.Whiteboard, WHITEBOARD_ENVELOPE_VERSION, `${epoch}`, senderIdentity])
    );

const readByteStreamWithinLimit = async (reader: ByteStreamReader) => {
    // Only the iterator's return() cancels a LiveKit stream; leaving it unread keeps it buffering.
    if ((reader.info.size ?? 0) > MAX_WHITEBOARD_ENVELOPE_BYTES) {
        await reader[Symbol.asyncIterator]().return?.();
        return null;
    }
    const chunks: ArrayLike<number>[] = [];
    let totalBytes = 0;
    for await (const chunk of reader) {
        totalBytes += chunk.byteLength;
        if (totalBytes > MAX_WHITEBOARD_ENVELOPE_BYTES) {
            return null;
        }
        chunks.push(chunk);
    }

    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
    }
    return bytes;
};

export const createWhiteboardTransport = ({
    room,
    meetCoreClient,
    reportMeetError,
}: {
    room: Room;
    meetCoreClient: MeetCoreClient;
    reportMeetError: ReportMeetError;
}): WhiteboardTransport & { dispose: () => void } => {
    const handlers = new Set<(payload: string, senderIdentity: string) => void>();
    const keyring = createWhiteboardKeyring(meetCoreClient);

    const reportReceiveError = (error: unknown) => reportMeetError('Failed to receive whiteboard event', error);

    const open = async (
        envelope: WhiteboardEnvelope,
        epoch: bigint,
        senderIdentity: string,
        key: Promise<AesGcmCryptoKey> | undefined
    ) => {
        if (!key) {
            return undefined;
        }
        try {
            const decrypted = await decryptData(
                await key,
                binaryStringToUint8Array(envelope.message),
                getSenderBoundAdditionalData(epoch, senderIdentity)
            );
            return textDecoder.decode(decrypted);
        } catch {
            return undefined;
        }
    };

    const canWaitForKeyOf = (epoch: bigint) => {
        const currentEpoch = keyring.getCurrentEpoch();
        return currentEpoch === undefined || (epoch >= currentEpoch && epoch <= currentEpoch + MAX_EPOCHS_AHEAD);
    };

    const decrypt = async (envelope: WhiteboardEnvelope, senderIdentity: string, reliable: boolean) => {
        const epoch = BigInt(envelope.epoch);
        const deadline = Date.now() + NEXT_KEY_TIMEOUT_MS;
        let key = keyring.getForEpoch(epoch);
        while (true) {
            const message = await open(envelope, epoch, senderIdentity, key);
            if (message !== undefined || !reliable) {
                return message;
            }
            const triedKey = key;
            key = keyring.getForEpoch(epoch);
            if (key === triedKey) {
                if (!canWaitForKeyOf(epoch) || !(await keyring.waitForNextKey(deadline))) {
                    return undefined;
                }
                key = keyring.getForEpoch(epoch);
            }
        }
    };

    const receiveEnvelope = async (bytes: Uint8Array<ArrayBuffer>, senderIdentity: string, reliable: boolean) => {
        let envelope: unknown;
        try {
            envelope = JSON.parse(textDecoder.decode(bytes));
        } catch {
            return;
        }

        if (!isWhiteboardEnvelope(envelope)) {
            return;
        }

        const message = await decrypt(envelope, senderIdentity, reliable);
        if (message === undefined) {
            if (reliable) {
                reportMeetError('Failed to decrypt whiteboard event', {
                    level: 'error',
                    context: { participantIdentity: senderIdentity, epoch: envelope.epoch },
                });
            }
            return;
        }

        handlers.forEach((handler) => handler(message, senderIdentity));
    };

    const handleDataReceived = (
        payload: Uint8Array<ArrayBuffer>,
        participant?: RemoteParticipant,
        kind?: unknown,
        topic?: string
    ) => {
        if (
            topic !== PublishableDataTypes.Whiteboard ||
            !participant ||
            payload.byteLength > MAX_WHITEBOARD_ENVELOPE_BYTES
        ) {
            return;
        }
        receiveEnvelope(payload, participant.identity, kind !== DataPacket_Kind.LOSSY).catch(reportReceiveError);
    };

    const handleByteStream = (reader: ByteStreamReader, { identity }: { identity: string }) => {
        readByteStreamWithinLimit(reader)
            .then((bytes) => {
                if (bytes) {
                    return receiveEnvelope(bytes, identity, true);
                }
            })
            .catch(reportReceiveError);
    };

    room.on('dataReceived', handleDataReceived);
    room.registerByteStreamHandler(PublishableDataTypes.Whiteboard, handleByteStream);

    const send = async (event: WhiteboardEvent, channel: WhiteboardChannel, destinations?: string[]) => {
        const { epoch, key } = await keyring.getCurrent();
        const encrypted = await encryptData(
            key,
            textEncoder.encode(JSON.stringify(event)),
            getSenderBoundAdditionalData(epoch, room.localParticipant.identity)
        );
        const envelope: WhiteboardEnvelope = {
            type: PublishableDataTypes.Whiteboard,
            version: WHITEBOARD_ENVELOPE_VERSION,
            epoch: `${epoch}`,
            message: uint8ArrayToBinaryString(encrypted),
        };
        const bytes = textEncoder.encode(JSON.stringify(envelope));
        const options = { topic: PublishableDataTypes.Whiteboard, destinationIdentities: destinations };

        switch (channel) {
            case 'unreliable':
                await room.localParticipant.publishData(bytes, { ...options, reliable: false });
                return;
            case 'reliable':
                if (bytes.byteLength > WHITEBOARD_LIMITS.maxPacketBytes) {
                    await room.localParticipant.sendBytes(bytes, options);
                    return;
                }
                await room.localParticipant.publishData(bytes, { ...options, reliable: true });
                return;
            case 'stream':
                await room.localParticipant.sendBytes(bytes, options);
                return;
            default: {
                const unhandledChannel: never = channel;
                throw new Error(`Unhandled whiteboard channel: ${unhandledChannel}`);
            }
        }
    };

    return {
        send,
        onReceive: (handler) => {
            handlers.add(handler);
            return () => {
                handlers.delete(handler);
            };
        },
        dispose: () => {
            keyring.dispose();
            handlers.clear();
            room.off('dataReceived', handleDataReceived);
            room.unregisterByteStreamHandler(PublishableDataTypes.Whiteboard);
        },
    };
};
