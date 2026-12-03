import type { ByteStreamHandler, ByteStreamReader, RemoteParticipant, Room } from 'livekit-client';
import { DataPacket_Kind } from 'livekit-client';

import type { WhiteboardEvent } from '@proton/meet/whiteboard/types';
import { WHITEBOARD_LIMITS } from '@proton/meet/whiteboard/types';

import { PublishableDataTypes } from '../../types';
import { forgetGroupKey, publishGroupKey } from '../../utils/groupKeyChanges';
import { createMeetCoreClientMock } from '../../wasm/__mocks__/MeetCoreClient.mock';
import { MAX_WHITEBOARD_ENVELOPE_BYTES, createWhiteboardTransport } from './createWhiteboardTransport';
import { NEXT_KEY_TIMEOUT_MS } from './whiteboardKeyring';

const SENDER = 'remote-sender';
const LOSSY = DataPacket_Kind.LOSSY;
const RELIABLE = DataPacket_Kind.RELIABLE;

const GROUP_KEY = new Uint8Array(32).fill(7).toBase64();
const NEXT_GROUP_KEY = new Uint8Array(32).fill(8).toBase64();
const LATER_GROUP_KEY = new Uint8Array(32).fill(9).toBase64();

const createMockRoom = (identity: string) => ({
    on: vi.fn(),
    off: vi.fn(),
    registerByteStreamHandler: vi.fn(),
    unregisterByteStreamHandler: vi.fn(),
    localParticipant: {
        identity,
        publishData: vi.fn().mockResolvedValue(undefined),
        sendBytes: vi.fn().mockResolvedValue(undefined),
    },
});

type MockRoom = ReturnType<typeof createMockRoom>;

const getDataReceivedHandler = (room: MockRoom) =>
    room.on.mock.calls.find((call) => call[0] === 'dataReceived')?.[1] as (
        payload: Uint8Array<ArrayBuffer>,
        participant?: RemoteParticipant,
        kind?: unknown,
        topic?: string
    ) => void;

const createByteStreamReader = (
    chunks: Uint8Array<ArrayBuffer>[],
    info: { size?: number } = { size: chunks.reduce((total, chunk) => total + chunk.byteLength, 0) }
) =>
    ({
        info,
        async *[Symbol.asyncIterator]() {
            yield* chunks;
        },
    }) as unknown as ByteStreamReader;

const cursorEvent: WhiteboardEvent = { kind: 'cursor', x: 1, y: 2, tool: 'pointer', button: 'up' };

const disposers: (() => void)[] = [];

const createParticipant = (identity: string, groupKey = { key: GROUP_KEY, epoch: 5n }) => {
    const room = createMockRoom(identity);
    const meetCoreClient = createMeetCoreClientMock({ getGroupKey: vi.fn().mockResolvedValue(groupKey) });
    const reportMeetError = vi.fn();
    const transport = createWhiteboardTransport({
        room: room as unknown as Room,
        meetCoreClient,
        reportMeetError,
    });
    disposers.push(transport.dispose);
    const handler = vi.fn();
    transport.onReceive(handler);
    const receive = (
        bytes: Uint8Array<ArrayBuffer>,
        { from = SENDER, kind = RELIABLE, topic = PublishableDataTypes.Whiteboard as string } = {}
    ) => getDataReceivedHandler(room)(bytes, { identity: from } as RemoteParticipant, kind, topic);
    const receiveStream = (reader: ByteStreamReader, from = SENDER) =>
        (room.registerByteStreamHandler.mock.calls[0][1] as ByteStreamHandler)(reader, { identity: from });
    return { room, meetCoreClient, reportMeetError, transport, handler, receive, receiveStream };
};

const createReceiver = (groupKey = { key: GROUP_KEY, epoch: 5n }) => {
    publishGroupKey(groupKey.key, groupKey.epoch);
    return createParticipant('local', groupKey);
};

const sendAsRemote = async (groupKey = { key: GROUP_KEY, epoch: 5n }) => {
    const sender = createParticipant(SENDER, groupKey);
    await sender.transport.send(cursorEvent, 'unreliable', ['local']);
    const [[bytes]] = sender.room.localParticipant.publishData.mock.calls;
    return bytes as Uint8Array<ArrayBuffer>;
};

const waitForTimer = async () => {
    while (vi.getTimerCount() === 0) {
        await new Promise((resolve) => setImmediate(resolve));
    }
};

const expectDropReported = (
    reportMeetError: ReturnType<typeof createParticipant>['reportMeetError'],
    participantIdentity: string,
    epoch: bigint
) =>
    vi.waitFor(() =>
        expect(reportMeetError).toHaveBeenCalledWith(
            'Failed to decrypt whiteboard event',
            expect.objectContaining({ context: { participantIdentity, epoch: String(epoch) } })
        )
    );

const ENVELOPE_HEADER_BYTES = 9;
const AES_GCM_IV_BYTES = 12;
const AES_GCM_TAG_BYTES = 16;

describe('createWhiteboardTransport', () => {
    afterEach(() => {
        disposers.splice(0).forEach((dispose) => dispose());
        forgetGroupKey();
        vi.useRealTimers();
    });

    describe('receiving', () => {
        it('decrypts an event with the whiteboard key of its epoch and hands it to the handlers', async () => {
            const bytes = await sendAsRemote();
            const { handler, meetCoreClient, receive } = createReceiver();

            receive(bytes);

            await vi.waitFor(() => expect(handler).toHaveBeenCalledWith(JSON.stringify(cursorEvent), SENDER));
            expect(meetCoreClient.getGroupKey).not.toHaveBeenCalled();
        });

        it('keeps waiting for the key of a reliable event two epochs ahead through the intermediate epoch', async () => {
            const bytes = await sendAsRemote({ key: LATER_GROUP_KEY, epoch: 7n });
            const { handler, reportMeetError, meetCoreClient, receive } = createReceiver();

            receive(bytes);
            await new Promise((resolve) => setTimeout(resolve, 10));
            publishGroupKey(NEXT_GROUP_KEY, 6n);
            await new Promise((resolve) => setTimeout(resolve, 10));
            expect(handler).not.toHaveBeenCalled();
            publishGroupKey(LATER_GROUP_KEY, 7n);

            await vi.waitFor(() => expect(handler).toHaveBeenCalledWith(JSON.stringify(cursorEvent), SENDER));
            expect(reportMeetError).not.toHaveBeenCalled();
            expect(meetCoreClient.getGroupKey).not.toHaveBeenCalled();
        });

        it('retries at once a reliable event whose new key was published while the old one was decrypting it', async () => {
            const bytes = await sendAsRemote({ key: NEXT_GROUP_KEY, epoch: 5n });
            const { handler, receive } = createReceiver();

            receive(bytes);
            publishGroupKey(NEXT_GROUP_KEY, 5n);

            await vi.waitFor(() => expect(handler).toHaveBeenCalledWith(JSON.stringify(cursorEvent), SENDER));
        });

        it('decrypts a reliable event of a group recreated under a known epoch once the new key is published', async () => {
            const bytes = await sendAsRemote({ key: NEXT_GROUP_KEY, epoch: 5n });
            const { handler, meetCoreClient, receive } = createReceiver();

            receive(bytes);
            await new Promise((resolve) => setTimeout(resolve, 10));
            expect(handler).not.toHaveBeenCalled();
            publishGroupKey(NEXT_GROUP_KEY, 5n);

            await vi.waitFor(() => expect(handler).toHaveBeenCalledWith(JSON.stringify(cursorEvent), SENDER));
            expect(meetCoreClient.getGroupKey).not.toHaveBeenCalled();
        });

        it('drops and reports a reliable event when no new key is published in time', async () => {
            const bytes = await sendAsRemote({ key: NEXT_GROUP_KEY, epoch: 6n });
            const { handler, reportMeetError, receive } = createReceiver();
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

            receive(bytes);
            await waitForTimer();
            publishGroupKey(GROUP_KEY, 5n);
            await vi.advanceTimersByTimeAsync(NEXT_KEY_TIMEOUT_MS - 1);
            expect(reportMeetError).not.toHaveBeenCalled();
            await vi.advanceTimersByTimeAsync(1);

            await expectDropReported(reportMeetError, SENDER, 6n);
            expect(handler).not.toHaveBeenCalled();
        });

        it('gives a reliable event of a later epoch change its own wait for the next key', async () => {
            const firstBytes = await sendAsRemote({ key: NEXT_GROUP_KEY, epoch: 6n });
            const laterBytes = await sendAsRemote({ key: LATER_GROUP_KEY, epoch: 7n });
            const { handler, reportMeetError, receive } = createReceiver();
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

            receive(firstBytes);
            await waitForTimer();
            publishGroupKey(NEXT_GROUP_KEY, 6n);
            await vi.waitFor(() => expect(handler).toHaveBeenCalledTimes(1));
            await vi.advanceTimersByTimeAsync(NEXT_KEY_TIMEOUT_MS - 1000);
            receive(laterBytes);
            await waitForTimer();
            await vi.advanceTimersByTimeAsync(2000);
            publishGroupKey(LATER_GROUP_KEY, 7n);

            await vi.waitFor(() => expect(handler).toHaveBeenCalledTimes(2));
            expect(reportMeetError).not.toHaveBeenCalled();
        });

        it.each([
            ['far ahead of', 1005n],
            ['older than', 4n],
        ])('drops and reports at once a reliable event of an epoch %s the current one', async (_, epoch) => {
            const bytes = await sendAsRemote({ key: NEXT_GROUP_KEY, epoch });
            const { handler, reportMeetError, receive } = createReceiver();

            receive(bytes);

            await expectDropReported(reportMeetError, SENDER, epoch);
            expect(handler).not.toHaveBeenCalled();
        });

        it('drops and reports a reliable event relayed under another participant identity', async () => {
            const bytes = await sendAsRemote();
            const { handler, reportMeetError, receive } = createReceiver();
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

            receive(bytes, { from: 'someone-else' });
            await waitForTimer();
            await vi.advanceTimersByTimeAsync(NEXT_KEY_TIMEOUT_MS);

            await expectDropReported(reportMeetError, 'someone-else', 5n);
            expect(handler).not.toHaveBeenCalled();
        });

        it('drops a lossy event it cannot decrypt without waiting, reporting it or asking meet-core', async () => {
            const relayedBytes = await sendAsRemote();
            const newerEpochBytes = await sendAsRemote({ key: NEXT_GROUP_KEY, epoch: 6n });
            const { handler, reportMeetError, meetCoreClient, receive } = createReceiver();
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

            receive(relayedBytes, { from: 'someone-else', kind: LOSSY });
            receive(newerEpochBytes, { kind: LOSSY });
            await vi.advanceTimersByTimeAsync(0);

            expect(vi.getTimerCount()).toBe(0);
            expect(handler).not.toHaveBeenCalled();
            expect(reportMeetError).not.toHaveBeenCalled();
            expect(meetCoreClient.getGroupKey).not.toHaveBeenCalled();
        });

        it('drops a version 1 JSON envelope and a truncated header', async () => {
            const { handler, reportMeetError, meetCoreClient, receive } = createReceiver();
            const legacyEnvelope = new TextEncoder().encode(
                JSON.stringify({ type: PublishableDataTypes.Whiteboard, version: 1, epoch: '5', message: 'ciphertext' })
            );

            receive(legacyEnvelope);
            receive(new Uint8Array([2, 0, 0]));
            await new Promise((resolve) => setTimeout(resolve, 10));

            expect(handler).not.toHaveBeenCalled();
            expect(reportMeetError).not.toHaveBeenCalled();
            expect(meetCoreClient.getGroupKey).not.toHaveBeenCalled();
        });

        it('ignores data packets on other topics', async () => {
            const bytes = await sendAsRemote();
            const { handler, meetCoreClient, receive } = createParticipant('local');

            receive(bytes, { topic: PublishableDataTypes.Message });

            await Promise.resolve();
            expect(meetCoreClient.getGroupKey).not.toHaveBeenCalled();
            expect(handler).not.toHaveBeenCalled();
        });

        it('receives an event sent as a byte stream', async () => {
            const bytes = await sendAsRemote();
            const { handler, receiveStream } = createReceiver();

            receiveStream(createByteStreamReader([bytes.slice(0, 10), bytes.slice(10)]));

            await vi.waitFor(() => expect(handler).toHaveBeenCalledWith(JSON.stringify(cursorEvent), SENDER));
        });

        it('drops a byte stream that grows past the envelope bound without declaring its size', async () => {
            const bytes = await sendAsRemote();
            const { handler, receiveStream } = createReceiver();
            const trailingWhitespace = new Uint8Array(MAX_WHITEBOARD_ENVELOPE_BYTES).fill(' '.charCodeAt(0));

            receiveStream(createByteStreamReader([bytes, trailingWhitespace], { size: undefined }));

            await new Promise((resolve) => setTimeout(resolve, 100));
            expect(handler).not.toHaveBeenCalled();
        });

        it('cancels a byte stream that declares a size over the envelope bound before its first chunk', async () => {
            const { meetCoreClient, receiveStream } = createParticipant('local');
            const cancel = vi.fn(async () => ({ done: true as const, value: undefined }));
            const reader = {
                info: { size: MAX_WHITEBOARD_ENVELOPE_BYTES + 1 },
                [Symbol.asyncIterator]: () => ({
                    next: () => new Promise<never>(() => {}),
                    return: cancel,
                }),
            } as unknown as ByteStreamReader;

            receiveStream(reader);

            await vi.waitFor(() => expect(cancel).toHaveBeenCalled());
            expect(meetCoreClient.getGroupKey).not.toHaveBeenCalled();
        });

        it('stops listening on dispose', () => {
            const { room, transport } = createParticipant('local');

            transport.dispose();

            expect(room.off).toHaveBeenCalledWith('dataReceived', getDataReceivedHandler(room));
            expect(room.unregisterByteStreamHandler).toHaveBeenCalledWith(PublishableDataTypes.Whiteboard);
        });
    });

    describe('sending', () => {
        it('encrypts the event with the whiteboard key and publishes it lossy to its destinations', async () => {
            const { room, transport } = createParticipant('local');

            await transport.send(cursorEvent, 'unreliable', ['a', 'b']);

            expect(room.localParticipant.publishData).toHaveBeenCalledWith(expect.any(Uint8Array), {
                reliable: false,
                topic: PublishableDataTypes.Whiteboard,
                destinationIdentities: ['a', 'b'],
            });
            const [[bytes]] = room.localParticipant.publishData.mock.calls as [Uint8Array<ArrayBuffer>][];
            expect(bytes[0]).toBe(2);
            expect(new DataView(bytes.buffer, bytes.byteOffset).getBigUint64(1)).toBe(5n);
            expect(new TextDecoder().decode(bytes)).not.toContain('pointer');
        });

        it('frames the ciphertext after a 9-byte header, without growing it', async () => {
            const { room, transport } = createParticipant('local');
            const event: WhiteboardEvent = {
                kind: 'stroke',
                id: 'é'.repeat(1_000),
                version: 1,
                fromIndex: 0,
                points: [],
            };

            await transport.send(event, 'reliable', ['a']);

            const [[bytes]] = room.localParticipant.publishData.mock.calls as [Uint8Array<ArrayBuffer>][];
            const plaintextBytes = new TextEncoder().encode(JSON.stringify(event)).byteLength;
            expect(bytes.byteLength).toBe(
                ENVELOPE_HEADER_BYTES + AES_GCM_IV_BYTES + plaintextBytes + AES_GCM_TAG_BYTES
            );
        });

        const largeEvent: WhiteboardEvent = {
            kind: 'stroke',
            id: 'b'.repeat(WHITEBOARD_LIMITS.maxPacketBytes),
            version: 1,
            fromIndex: 0,
            points: [],
        };

        it.each([
            [
                'publishes a small reliable event as a reliable data packet',
                cursorEvent,
                'reliable',
                'publishData',
                { reliable: true },
            ],
            ['sends a reliable event above the packet limit as a byte stream', largeEvent, 'reliable', 'sendBytes', {}],
            ['sends a stream event as a byte stream', cursorEvent, 'stream', 'sendBytes', {}],
        ] as const)('%s to its destinations', async (_, event, channel, method, options) => {
            const { room, transport } = createParticipant('local');
            const otherMethod = method === 'publishData' ? 'sendBytes' : 'publishData';

            await transport.send(event, channel, ['a', 'b']);

            expect(room.localParticipant[method]).toHaveBeenCalledWith(expect.any(Uint8Array), {
                ...options,
                topic: PublishableDataTypes.Whiteboard,
                destinationIdentities: ['a', 'b'],
            });
            expect(room.localParticipant[otherMethod]).not.toHaveBeenCalled();
        });
    });
});
