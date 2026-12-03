import { restoreElements } from '@excalidraw/excalidraw';
import type { ExcalidrawElement, ExcalidrawFreeDrawElement } from '@excalidraw/excalidraw/element/types';
import type { AppState, Collaborator, ExcalidrawImperativeAPI, SceneData } from '@excalidraw/excalidraw/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createWhiteboardSync } from './WhiteboardSync';
import { parseWhiteboardEvent } from './parseWhiteboardEvent';
import {
    WHITEBOARD_LIMITS,
    type WhiteboardChannel,
    type WhiteboardEvent,
    type WhiteboardSync,
    type WhiteboardTransport,
} from './types';

vi.hoisted(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({})) as unknown as HTMLCanvasElement['getContext'];
});

const idleAppState = { newElement: null } as unknown as AppState;

const makeElement = (overrides: Record<string, unknown>): ExcalidrawElement => {
    const [element] = restoreElements(
        [
            {
                type: 'rectangle',
                x: 0,
                y: 0,
                width: 10,
                height: 10,
                version: 1,
                versionNonce: 1,
                index: 'a0',
                ...overrides,
            } as unknown as ExcalidrawElement,
        ],
        null
    );
    return element;
};

// restoreElements drops freedraw elements under two points, which the editor holds right after pointer down.
const makeStroke = (points: [number, number][], version: number, versionNonce = 1) =>
    ({
        ...makeElement({
            id: 'stroke',
            type: 'freedraw',
            points: [
                [0, 0],
                [0, 0],
            ],
            pressures: [],
            simulatePressure: true,
            version,
            versionNonce,
        }),
        points,
    }) as ExcalidrawFreeDrawElement;

const drawingAppState = (element: ExcalidrawElement) => ({ newElement: element }) as unknown as AppState;

const createFakeTransport = () => {
    const sent: { event: WhiteboardEvent; channel: WhiteboardChannel; destinations?: string[] }[] = [];
    let handler: ((payload: string, sender: string) => void) | undefined;
    const transport: WhiteboardTransport = {
        send: async (event, channel, destinations) => {
            sent.push({ event: JSON.parse(JSON.stringify(event)), channel, destinations });
        },
        onReceive: (nextHandler) => {
            handler = nextHandler;
            return () => {
                handler = undefined;
            };
        },
    };
    const receive = (event: object, sender = 'bob') => handler?.(JSON.stringify(event), sender);
    const sentOfKind = <Kind extends WhiteboardEvent['kind']>(kind: Kind) =>
        sent.filter((entry): entry is typeof entry & { event: Extract<WhiteboardEvent, { kind: Kind }> } => {
            return entry.event.kind === kind;
        });
    return { transport, sent, receive, sentOfKind };
};

const createSync = (transport: WhiteboardTransport, getRemoteHolders: () => string[]) =>
    createWhiteboardSync({
        transport,
        getRemoteHolders,
        getCollaboratorInfo: (identity) => ({
            username: identity,
            color: { background: '#ffffff', stroke: '#000000' },
        }),
        onBoardFull: vi.fn(),
        onContentTooLarge: vi.fn(),
    });

const createFakeEditor = () => {
    let elements: readonly ExcalidrawElement[] = [];
    let collaborators = new Map<string, Collaborator>();
    const captureUpdates: SceneData['captureUpdate'][] = [];
    const api = {
        getSceneElementsIncludingDeleted: () => elements,
        getAppState: () => idleAppState,
        updateScene: (sceneData: SceneData) => {
            if (sceneData.elements) {
                elements = sceneData.elements as readonly ExcalidrawElement[];
                captureUpdates.push(sceneData.captureUpdate);
            }
            if (sceneData.collaborators) {
                collaborators = sceneData.collaborators;
            }
        },
    } as unknown as ExcalidrawImperativeAPI;
    return {
        api,
        getElements: () => elements,
        getCollaborators: () => collaborators,
        captureUpdates,
    };
};

const createNetwork = () => {
    const peers: {
        identity: string;
        transport: ReturnType<typeof createFakeTransport>;
        onBoardFull: () => void;
        onContentTooLarge: () => void;
        sync: WhiteboardSync;
    }[] = [];
    const delivered: { event: WhiteboardEvent; sender: string }[] = [];
    const join = (identity: string) => {
        const transport = createFakeTransport();
        const onBoardFull = vi.fn();
        const onContentTooLarge = vi.fn();
        const peer = {
            identity,
            transport,
            onBoardFull,
            onContentTooLarge,
            sync: createWhiteboardSync({
                transport: transport.transport,
                getRemoteHolders: () => peers.map((other) => other.identity).filter((other) => other !== identity),
                getCollaboratorInfo: (other) => ({
                    username: other,
                    color: { background: '#ffffff', stroke: '#000000' },
                }),
                onBoardFull,
                onContentTooLarge,
            }),
        };
        peers.push(peer);
        return peer;
    };
    const deliver = () => {
        for (const from of peers) {
            for (const { event, destinations } of from.transport.sent.splice(0)) {
                delivered.push({ event, sender: from.identity });
                for (const to of peers) {
                    if (to !== from && (!destinations || destinations.includes(to.identity))) {
                        to.transport.receive(event, from.identity);
                    }
                }
            }
        }
    };
    const runFor = (milliseconds: number) => {
        for (let elapsed = 0; elapsed < milliseconds; elapsed += 1_000) {
            vi.advanceTimersByTime(1_000);
            deliver();
        }
    };
    const broadcast = (event: object, sender: string) => {
        for (const peer of peers) {
            peer.transport.receive(event, sender);
        }
    };
    const sceneFingerprints = () => peers.map((peer) => peer.sync.getDebugState().sceneFingerprint);
    const syncRequests = () => delivered.filter(({ event }) => event.kind === 'syncRequest');
    const dispose = () => peers.forEach((peer) => peer.sync.dispose());
    return { join, runFor, broadcast, delivered, sceneFingerprints, syncRequests, dispose };
};

const base62Digits = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const fractionalIndex = (position: number) =>
    `c${[62 * 62, 62, 1].map((place) => base62Digits[Math.floor(position / place) % 62]).join('')}`;

// hashElementsVersion hashes only the versionNonce sequence, so every version needs its own nonce, like Excalidraw.
let lastNonce = 0;
const nextNonce = () => (lastNonce += 1);
const rectangle = makeElement({});
const shapeAt = (position: number, overrides: Partial<ExcalidrawElement> = {}) =>
    ({
        ...rectangle,
        id: `shape-${position}`,
        index: fractionalIndex(position),
        versionNonce: nextNonce(),
        ...overrides,
    }) as ExcalidrawElement;
const shapesAt = (from: number, count: number, overrides: Partial<ExcalidrawElement> = {}) =>
    Array.from({ length: count }, (_, offset) => shapeAt(from + offset, overrides));
const nextVersion = (element: ExcalidrawElement, overrides: Partial<ExcalidrawElement>) =>
    ({ ...element, ...overrides, version: element.version + 1, versionNonce: nextNonce() }) as ExcalidrawElement;
const countLive = (sync: WhiteboardSync) => sync.getElements().filter(({ isDeleted }) => !isDeleted).length;

// One change may add at most 256 KB of new elements, about 600 of these shapes.
const shapesPerChange = 500;
const drawInChanges = (
    existing: readonly ExcalidrawElement[],
    added: readonly ExcalidrawElement[],
    draw: (elements: readonly ExcalidrawElement[]) => void,
    elementsPerChange = shapesPerChange
) => {
    for (let start = 0; start < added.length; start += elementsPerChange) {
        draw([...existing, ...added.slice(0, start + elementsPerChange)]);
    }
};

/** Alice draws in an editor; the board holds `tombstoneCount` deleted shapes, then `liveCount` live ones. */
const openBoard = (liveCount: number, tombstoneCount: number, identities = ['alice', 'bob']) => {
    const network = createNetwork();
    const [alice, ...others] = identities.map(network.join);
    const editor = createFakeEditor();
    alice.sync.attachEditor(editor.api);
    const draw = (elements: readonly ExcalidrawElement[]) => {
        editor.api.updateScene({ elements });
        alice.sync.handleEditorChange(editor.getElements(), idleAppState);
    };
    const editElements = (ids: Set<string>, overrides: Partial<ExcalidrawElement>) =>
        draw(editor.getElements().map((element) => (ids.has(element.id) ? nextVersion(element, overrides) : element)));
    const addShapes = (shapes: readonly ExcalidrawElement[]) => drawInChanges(editor.getElements(), shapes, draw);
    draw(shapesAt(0, tombstoneCount, { isDeleted: true, version: 2 }));
    addShapes(shapesAt(tombstoneCount, liveCount));
    network.runFor(1_000);
    return { network, alice, others, editor, draw, editElements, addShapes, end: tombstoneCount + liveCount };
};

describe('createWhiteboardSync', () => {
    let fake: ReturnType<typeof createFakeTransport>;
    let remoteHolders: string[];
    let sync: WhiteboardSync;

    beforeEach(() => {
        vi.useFakeTimers();
        fake = createFakeTransport();
        remoteHolders = ['dave', 'bob', 'carol'];
        sync = createSync(fake.transport, () => remoteHolders);
    });

    afterEach(() => {
        sync.dispose();
        vi.useRealTimers();
    });

    describe('local changes', () => {
        it('sends only the elements whose version moved since the last send', () => {
            const first = makeElement({ id: 'first', index: 'a0' });
            const second = makeElement({ id: 'second', index: 'a1' });
            sync.handleEditorChange([first, second], idleAppState);
            vi.advanceTimersByTime(100);
            sync.handleEditorChange(
                [first, makeElement({ id: 'second', index: 'a1', version: 2, x: 50 })],
                idleAppState
            );
            vi.advanceTimersByTime(100);

            const updates = fake.sentOfKind('update');
            expect(updates.map(({ event }) => event.elements.map(({ id, version }) => [id, version]))).toEqual([
                [
                    ['first', 1],
                    ['second', 1],
                ],
                [['second', 2]],
            ]);
            expect(updates.every(({ channel }) => channel === 'reliable')).toBe(true);
        });

        it('sends nothing when only the app state changed', () => {
            const element = makeElement({ id: 'first' });
            sync.handleEditorChange([element], idleAppState);
            vi.advanceTimersByTime(100);
            sync.handleEditorChange([element], { ...idleAppState, zoom: { value: 2 } } as unknown as AppState);
            vi.advanceTimersByTime(100);

            expect(fake.sentOfKind('update')).toHaveLength(1);
        });

        it('throttles bursts of edits into one update per interval', () => {
            sync.handleEditorChange([makeElement({ id: 'first', version: 1 })], idleAppState);
            sync.handleEditorChange([makeElement({ id: 'first', version: 2 })], idleAppState);
            sync.handleEditorChange([makeElement({ id: 'first', version: 3 })], idleAppState);
            expect(fake.sentOfKind('update')).toHaveLength(1);

            vi.advanceTimersByTime(80);

            expect(fake.sentOfKind('update').map(({ event }) => event.elements[0].version)).toEqual([1, 3]);
        });

        it('does not echo back elements received from others', () => {
            fake.receive({ kind: 'update', elements: [makeElement({ id: 'remote', version: 4 })] });
            sync.handleEditorChange(sync.getElements(), idleAppState);
            vi.advanceTimersByTime(100);

            expect(fake.sentOfKind('update')).toHaveLength(0);
        });
    });

    describe('remote merge without the editor', () => {
        it('keeps the higher version and breaks ties with the lower versionNonce', () => {
            const receiveVersion = (version: number, versionNonce: number, x: number) =>
                fake.receive({ kind: 'update', elements: [makeElement({ id: 'shape', version, versionNonce, x })] });
            const currentX = () => sync.getElements()[0].x;

            receiveVersion(2, 5, 1);
            receiveVersion(2, 9, 2);
            expect(currentX()).toBe(1);
            receiveVersion(2, 3, 3);
            expect(currentX()).toBe(3);
            receiveVersion(1, 0, 4);
            expect(currentX()).toBe(3);
            receiveVersion(3, 100, 5);
            expect(currentX()).toBe(5);
        });

        it('keeps the sender z-order when an update holds elements out of index order', () => {
            const bob = createFakeTransport();
            const bobSync = createSync(bob.transport, () => ['alice']);
            const forwardAliceUpdates = () => {
                for (const { event } of fake.sentOfKind('update')) {
                    bob.receive(event, 'alice');
                }
                fake.sent.length = 0;
            };

            sync.handleEditorChange(
                [makeElement({ id: 'first', index: 'a0' }), makeElement({ id: 'second', index: 'a1' })],
                idleAppState
            );
            vi.advanceTimersByTime(100);
            forwardAliceUpdates();
            sync.handleEditorChange(
                [
                    makeElement({ id: 'second', index: 'a1', version: 2, x: 5 }),
                    makeElement({ id: 'first', index: 'a2', version: 2, x: 5 }),
                ],
                idleAppState
            );
            vi.advanceTimersByTime(100);
            forwardAliceUpdates();

            const describeScene = (scene: WhiteboardSync) =>
                scene.getElements().map(({ id, index, version, versionNonce }) => [id, index, version, versionNonce]);
            expect(describeScene(bobSync)).toEqual(describeScene(sync));
            expect(bobSync.getDebugState().sceneFingerprint).toBe(sync.getDebugState().sceneFingerprint);
            bobSync.dispose();
        });

        it('hands a late joiner the same scene when two people added shapes at the same index', () => {
            const carol = createFakeTransport();
            const carolSync = createSync(carol.transport, () => ['alice']);
            sync.handleEditorChange([makeElement({ id: 'from-alice', index: 'a1', versionNonce: 7 })], idleAppState);
            fake.receive({ kind: 'update', elements: [makeElement({ id: 'from-bob', index: 'a1', versionNonce: 8 })] });

            fake.receive({ kind: 'syncRequest' }, 'carol');
            carol.receive(fake.sentOfKind('snapshot')[0].event, 'alice');

            const describeScene = (scene: WhiteboardSync) =>
                scene.getElements().map(({ id, index, version, versionNonce }) => [id, index, version, versionNonce]);
            expect(describeScene(carolSync)).toEqual(describeScene(sync));
            expect(carolSync.getDebugState().sceneFingerprint).toBe(sync.getDebugState().sceneFingerprint);
            carolSync.dispose();
        });
    });

    describe('freehand strokes', () => {
        it('sends the first version as an update, new points as strokes, then the final element', () => {
            const twoPoints = makeStroke(
                [
                    [0, 0],
                    [1, 1],
                ],
                2
            );
            const onePoint = { ...twoPoints, points: [twoPoints.points[0]], version: 1 } as ExcalidrawElement;
            sync.handleEditorChange([onePoint], drawingAppState(onePoint));
            vi.advanceTimersByTime(80);
            sync.handleEditorChange([twoPoints], drawingAppState(twoPoints));
            vi.advanceTimersByTime(80);
            const fivePoints = makeStroke(
                [
                    [0, 0],
                    [1, 1],
                    [2, 2],
                    [3, 3],
                    [4, 4],
                ],
                3
            );
            sync.handleEditorChange([fivePoints], drawingAppState(fivePoints));
            vi.advanceTimersByTime(80);
            const final = { ...fivePoints, version: 4 };
            sync.handleEditorChange([final], idleAppState);
            vi.advanceTimersByTime(100);

            expect(fake.sent.map(({ event, channel }) => [event.kind, channel])).toEqual([
                ['update', 'reliable'],
                ['stroke', 'unreliable'],
                ['update', 'reliable'],
            ]);
            const [announce, finalUpdate] = fake.sentOfKind('update');
            expect(announce.event.elements[0]).toMatchObject({ id: 'stroke', version: 2 });
            expect(fake.sentOfKind('stroke')[0].event).toMatchObject({
                id: 'stroke',
                version: 3,
                fromIndex: 2,
                points: [
                    [2, 2],
                    [3, 3],
                    [4, 4],
                ],
            });
            expect(finalUpdate.event.elements[0]).toMatchObject({ id: 'stroke', version: 4 });
        });

        it('splits long runs of new points into small stroke events', () => {
            const announce = makeStroke(
                [
                    [0, 0],
                    [1, 1],
                ],
                2
            );
            sync.handleEditorChange([announce], drawingAppState(announce));
            vi.advanceTimersByTime(80);
            const points = Array.from({ length: 300 }, (_, index): [number, number] => [
                index + 0.123456789,
                index + 0.987654321,
            ]);
            const long = makeStroke(points, 3);
            sync.handleEditorChange([long], drawingAppState(long));

            const strokes = fake.sentOfKind('stroke');
            expect(strokes.length).toBeGreaterThan(1);
            expect(strokes.every(({ event }) => JSON.stringify(event).length < 1_000)).toBe(true);
            expect(strokes.flatMap(({ event }) => event.points)).toEqual(points.slice(2));
            expect(strokes.map(({ event }) => event.fromIndex)).toEqual(
                strokes.map((_, index) =>
                    strokes.slice(0, index).reduce((count, { event }) => count + event.points.length, 2)
                )
            );
        });

        it('appends received stroke points and recomputes the size', () => {
            fake.receive({
                kind: 'update',
                elements: [
                    makeStroke(
                        [
                            [0, 0],
                            [1, 1],
                        ],
                        2
                    ),
                ],
            });
            fake.receive({
                kind: 'stroke',
                id: 'stroke',
                version: 3,
                fromIndex: 2,
                points: [
                    [5, 3],
                    [-2, 4],
                ],
            });

            expect(sync.getElements()[0]).toMatchObject({
                points: [
                    [0, 0],
                    [1, 1],
                    [5, 3],
                    [-2, 4],
                ],
                width: 7,
                height: 4,
            });
        });

        it('stops growing a previewed stroke at 50,000 points', () => {
            const points = Array.from({ length: 49_998 }, (_, index): [number, number] => [index % 100, 0]);
            fake.receive({ kind: 'update', elements: [makeStroke(points, 2)] });

            fake.receive({ kind: 'stroke', id: 'stroke', version: 3, fromIndex: 49_998, points: [[-5, 7]] });
            fake.receive({
                kind: 'stroke',
                id: 'stroke',
                version: 3,
                fromIndex: 49_999,
                points: [
                    [500, 9],
                    [1, 1],
                ],
            });

            expect(sync.getElements()[0]).toMatchObject({ width: 104, height: 7 });
            expect(sync.getDebugState().elements[0].pointCount).toBe(49_999);
        });

        it('replaces a previewed stroke with the next update even when its version would lose', () => {
            fake.receive({
                kind: 'update',
                elements: [
                    makeStroke(
                        [
                            [0, 0],
                            [1, 1],
                        ],
                        2
                    ),
                ],
            });
            fake.receive({ kind: 'stroke', id: 'stroke', version: 3, fromIndex: 2, points: [[2, 2]] });
            const final = makeStroke(
                [
                    [0, 0],
                    [1, 1],
                    [2, 2],
                    [3, 3],
                ],
                3,
                999
            );
            fake.receive({ kind: 'update', elements: [final] });

            expect(sync.getDebugState().elements).toEqual([
                { id: 'stroke', type: 'freedraw', version: 3, isDeleted: false, pointCount: 4 },
            ]);
        });

        it('drops stroke chunks that skip points and appends only the tail of overlapping ones', () => {
            fake.receive({
                kind: 'update',
                elements: [
                    makeStroke(
                        [
                            [0, 0],
                            [1, 1],
                        ],
                        2
                    ),
                ],
            });
            fake.receive({ kind: 'stroke', id: 'stroke', version: 4, fromIndex: 3, points: [[9, 9]] });
            expect(sync.getDebugState().elements[0].pointCount).toBe(2);

            fake.receive({
                kind: 'stroke',
                id: 'stroke',
                version: 4,
                fromIndex: 1,
                points: [
                    [1, 1],
                    [2, 2],
                ],
            });
            expect(sync.getElements()[0]).toMatchObject({
                points: [
                    [0, 0],
                    [1, 1],
                    [2, 2],
                ],
            });
        });
    });

    describe('late joiners', () => {
        it('answers a sync request with a snapshot addressed to the requester only, deleted elements included', () => {
            sync.handleEditorChange(
                [
                    makeElement({ id: 'first', index: 'a0' }),
                    makeElement({ id: 'erased', index: 'a1', isDeleted: true }),
                ],
                idleAppState
            );
            fake.receive({ kind: 'syncRequest' }, 'carol');

            const snapshots = fake.sentOfKind('snapshot');
            expect(snapshots).toHaveLength(1);
            expect(snapshots[0].channel).toBe('stream');
            expect(snapshots[0].destinations).toEqual(['carol']);
            expect(snapshots[0].event.elements.map(({ id, isDeleted }) => [id, isDeleted])).toEqual([
                ['first', false],
                ['erased', true],
            ]);
        });

        it('answers each requester at most once every 5 seconds, a repeated request at the end of the window', () => {
            sync.handleEditorChange([makeElement({ id: 'first' })], idleAppState);
            const snapshotDestinations = () => fake.sentOfKind('snapshot').map(({ destinations }) => destinations);

            fake.receive({ kind: 'syncRequest' }, 'carol');
            fake.receive({ kind: 'syncRequest' }, 'dave');
            vi.advanceTimersByTime(3_000);
            fake.receive({ kind: 'syncRequest' }, 'carol');
            fake.receive({ kind: 'syncRequest' }, 'carol');
            vi.advanceTimersByTime(1_999);
            expect(snapshotDestinations()).toEqual([['carol'], ['dave']]);

            vi.advanceTimersByTime(1);
            expect(snapshotDestinations()).toEqual([['carol'], ['dave'], ['carol']]);

            vi.advanceTimersByTime(10_000);
            expect(snapshotDestinations()).toEqual([['carol'], ['dave'], ['carol']]);
        });

        it('sends no delayed snapshot once disposed', () => {
            sync.handleEditorChange([makeElement({ id: 'first' })], idleAppState);
            fake.receive({ kind: 'syncRequest' }, 'carol');
            fake.receive({ kind: 'syncRequest' }, 'carol');
            sync.dispose();
            vi.advanceTimersByTime(5_000);
            expect(fake.sentOfKind('snapshot')).toHaveLength(1);
        });

        it('hands a late opener a scene over 5 MB in full, in snapshots the receiver accepts', () => {
            const strokes = Array.from({ length: 1_700 }, (_, strokeIndex) => ({
                ...makeStroke(
                    Array.from({ length: 120 }, (_, pointIndex): [number, number] => [
                        strokeIndex + pointIndex + 0.123456789,
                        strokeIndex - pointIndex + 0.987654321,
                    ]),
                    1
                ),
                id: `stroke-${strokeIndex}`,
            }));
            drawInChanges([], strokes, (elements) => sync.handleEditorChange(elements, idleAppState), 40);
            expect(JSON.stringify(sync.getElements()).length).toBeGreaterThan(WHITEBOARD_LIMITS.maxSnapshotBytes);
            const carol = createFakeTransport();
            const carolSync = createSync(carol.transport, () => ['alice', 'bob']);

            carolSync.requestSync();
            fake.receive({ kind: 'syncRequest' }, 'carol');
            const snapshots = fake.sentOfKind('snapshot');
            for (const { event } of snapshots) {
                carol.receive(event, 'alice');
            }
            vi.advanceTimersByTime(10_000);

            expect(
                snapshots.every(({ channel, destinations }) => channel === 'stream' && destinations?.[0] === 'carol')
            ).toBe(true);
            expect(snapshots.every(({ event }) => parseWhiteboardEvent(JSON.stringify(event)) !== null)).toBe(true);
            expect(carolSync.getDebugState().elements).toEqual(sync.getDebugState().elements);
            expect(carol.sentOfKind('syncRequest').map(({ destinations }) => destinations)).toEqual([['alice']]);
            carolSync.dispose();
        });

        it('asks the lowest holder first, then the next one every 5 seconds until a snapshot arrives', () => {
            sync.requestSync();
            vi.advanceTimersByTime(5_000);
            fake.receive({ kind: 'snapshot', elements: [makeElement({ id: 'remote' })] }, 'carol');
            vi.advanceTimersByTime(10_000);

            expect(fake.sentOfKind('syncRequest').map(({ destinations, channel }) => [destinations, channel])).toEqual([
                [['bob'], 'reliable'],
                [['carol'], 'reliable'],
            ]);
            expect(sync.getElements().map(({ id }) => id)).toEqual(['remote']);
        });

        it('stops asking when every holder was tried', () => {
            remoteHolders = ['bob'];
            sync.requestSync();
            vi.advanceTimersByTime(20_000);

            expect(fake.sentOfKind('syncRequest')).toHaveLength(1);
        });
    });

    describe('drift detection', () => {
        it('requests a sync on the third mismatching scene fingerprint in a row from a holder', () => {
            fake.receive({ kind: 'sceneFingerprint', fingerprint: 1 });
            fake.receive({ kind: 'sceneFingerprint', fingerprint: 1 });
            expect(fake.sentOfKind('syncRequest')).toHaveLength(0);

            fake.receive({ kind: 'sceneFingerprint', fingerprint: 1 });
            expect(fake.sentOfKind('syncRequest')).toHaveLength(1);
        });

        it('starts counting again after a matching fingerprint', () => {
            fake.receive({ kind: 'sceneFingerprint', fingerprint: 1 });
            fake.receive({ kind: 'sceneFingerprint', fingerprint: 1 });
            fake.receive({ kind: 'sceneFingerprint', fingerprint: sync.getDebugState().sceneFingerprint });
            fake.receive({ kind: 'sceneFingerprint', fingerprint: 1 });

            expect(fake.sentOfKind('syncRequest')).toHaveLength(0);
        });

        it('sends its scene fingerprint to the other holders every 5 seconds', () => {
            sync.handleEditorChange([makeElement({ id: 'first' })], idleAppState);
            vi.advanceTimersByTime(5_000);

            expect(
                fake
                    .sentOfKind('sceneFingerprint')
                    .map(({ event, channel, destinations }) => [event.fingerprint, channel, destinations])
            ).toEqual([[sync.getDebugState().sceneFingerprint, 'unreliable', ['dave', 'bob', 'carol']]]);
        });

        it('sends no scene fingerprint or cursor while nobody else holds the board', () => {
            remoteHolders = [];
            sync.handlePointerUpdate({ pointer: { x: 1, y: 1, tool: 'pointer' }, button: 'up' });
            vi.advanceTimersByTime(5_000);

            expect(fake.sentOfKind('sceneFingerprint')).toHaveLength(0);
            expect(fake.sentOfKind('cursor')).toHaveLength(0);
        });
    });

    describe('incoming events', () => {
        it('drops image elements and strips links and custom data', () => {
            fake.receive({
                kind: 'update',
                elements: [
                    makeElement({ id: 'shape', link: 'https://example.com', customData: { secret: true } }),
                    { ...makeElement({ id: 'picture', index: 'a1' }), type: 'image', fileId: 'file' },
                ],
            });

            const elements = sync.getElements();
            expect(elements.map(({ id }) => id)).toEqual(['shape']);
            expect(elements[0].link).toBeNull();
            expect(elements[0]).not.toHaveProperty('customData');
        });

        it('drops an update that would grow the scene beyond the element limit', () => {
            const elements = Array.from({ length: 5_000 }, (_, index) => makeElement({ id: `element-${index}` }));
            fake.receive({ kind: 'snapshot', elements });
            fake.receive({ kind: 'update', elements: [makeElement({ id: 'one-too-many' })] });

            expect(sync.getElements()).toHaveLength(5_000);
            expect(sync.getElements().some(({ id }) => id === 'one-too-many')).toBe(false);
        });
    });

    describe('scenes every peer keeps alike', () => {
        it.each([
            ['a shape', { ...makeElement({ id: 'ghost', index: 'a1' }), width: 0, height: 0 }],
            [
                'a line',
                {
                    ...makeElement({
                        id: 'ghost',
                        index: 'a1',
                        type: 'line',
                        points: [
                            [0, 0],
                            [5, 5],
                        ],
                    }),
                    points: [[0, 0]],
                },
            ],
        ])('leaves no trace of %s clicked without dragging, and fingerprints keep matching', (_, ghost) => {
            const network = createNetwork();
            const alice = network.join('alice');
            network.join('bob');
            const editor = createFakeEditor();
            alice.sync.attachEditor(editor.api);
            const drawn = makeElement({ id: 'drawn' });
            editor.api.updateScene({ elements: [drawn] });
            alice.sync.handleEditorChange(editor.getElements(), idleAppState);
            network.runFor(1_000);

            editor.api.updateScene({ elements: [drawn, ghost as ExcalidrawElement] });
            alice.sync.handleEditorChange(editor.getElements(), drawingAppState(ghost as ExcalidrawElement));
            editor.api.updateScene({ elements: [drawn] });
            alice.sync.handleEditorChange(editor.getElements(), idleAppState);
            network.runFor(60_000);

            expect(editor.getElements().map(({ id }) => id)).toEqual(['drawn']);
            expect(alice.sync.getElements().map(({ id }) => id)).toEqual(['drawn']);
            expect(new Set(network.sceneFingerprints()).size).toBe(1);
            expect(network.syncRequests()).toEqual([]);
            network.dispose();
        });

        it.each(['image', 'embeddable'])(
            'keeps a locally created %s out of the scene, the updates and the fingerprint',
            (type) => {
                const network = createNetwork();
                const alice = network.join('alice');
                network.join('bob');
                const editor = createFakeEditor();
                alice.sync.attachEditor(editor.api);
                const shape = makeElement({ id: 'shape' });
                const blocked = {
                    ...makeElement({ id: 'blocked', index: 'a1' }),
                    type,
                    fileId: 'file',
                } as unknown as ExcalidrawElement;
                editor.api.updateScene({ elements: [shape, blocked] });
                alice.sync.handleEditorChange(editor.getElements(), idleAppState);
                network.runFor(60_000);

                const sentIds = network.delivered.flatMap(({ event }) =>
                    event.kind === 'update' ? event.elements.map(({ id }) => id) : []
                );
                expect(sentIds).toEqual(['shape']);
                expect(editor.getElements().map(({ id }) => id)).toEqual(['shape']);
                expect(new Set(network.sceneFingerprints()).size).toBe(1);
                expect(network.syncRequests()).toEqual([]);
                network.dispose();
            }
        );

        it('keeps syncing past 5,000 created elements while fewer are live, and hands the board to a late opener', () => {
            const network = createNetwork();
            const alice = network.join('alice');
            const bob = network.join('bob');
            const first = Array.from({ length: WHITEBOARD_LIMITS.maxElements }, (_, index) =>
                makeElement({ id: `first-${index}` })
            );
            const draw = (elements: readonly ExcalidrawElement[]) =>
                alice.sync.handleEditorChange(elements, idleAppState);
            drawInChanges([], first, draw);
            network.runFor(1_000);
            const cleared = first.map((element) => ({ ...element, isDeleted: true, version: 2 }));
            const second = Array.from({ length: 1_000 }, (_, index) => makeElement({ id: `second-${index}` }));
            drawInChanges(cleared, second, draw);
            network.runFor(1_000);
            const carol = network.join('carol');
            carol.sync.requestSync();
            network.runFor(60_000);

            const liveIds = (peer: WhiteboardSync) =>
                peer
                    .getElements()
                    .filter(({ isDeleted }) => !isDeleted)
                    .map(({ id }) => id);
            expect(liveIds(alice.sync)).toHaveLength(1_000);
            expect(liveIds(bob.sync)).toEqual(liveIds(alice.sync));
            expect(liveIds(carol.sync)).toEqual(liveIds(alice.sync));
            expect(new Set(network.sceneFingerprints()).size).toBe(1);
            expect(network.syncRequests().map(({ sender }) => sender)).toEqual(['carol']);
            network.dispose();
        });
    });

    describe('the live element cap', () => {
        const { maxElements } = WHITEBOARD_LIMITS;
        const tombstoneCount = 1_000;
        const changedCount = 20;
        const idsAt = (from: number) => new Set(shapesAt(from, changedCount).map(({ id }) => id));
        type Board = ReturnType<typeof openBoard>;
        const events: { name: string; run: (board: Board) => void; expectedLive: (liveCount: number) => number }[] = [
            {
                name: 'local new live elements',
                run: (board) => board.draw([...board.editor.getElements(), ...shapesAt(board.end, changedCount)]),
                expectedLive: (liveCount) => Math.min(liveCount + changedCount, maxElements),
            },
            {
                name: 'local edits of existing elements',
                run: (board) => board.editElements(idsAt(tombstoneCount), { x: 1 }),
                expectedLive: (liveCount) => liveCount,
            },
            {
                name: 'local deletes',
                run: (board) => board.editElements(idsAt(tombstoneCount), { isDeleted: true }),
                expectedLive: (liveCount) => liveCount - changedCount,
            },
            {
                name: 'local revives (undo) of tombstones',
                run: (board) => board.editElements(idsAt(0), { isDeleted: false }),
                expectedLive: (liveCount) => Math.min(liveCount + changedCount, maxElements),
            },
            {
                name: 'a remote batch with new live elements',
                run: (board) =>
                    board.network.broadcast({ kind: 'update', elements: shapesAt(board.end, changedCount) }, 'dave'),
                expectedLive: (liveCount) => Math.min(liveCount + changedCount, maxElements),
            },
            {
                name: 'a remote batch with edits',
                run: (board) =>
                    board.network.broadcast(
                        {
                            kind: 'update',
                            elements: shapesAt(tombstoneCount, changedCount).map((element) =>
                                nextVersion(element, { x: 1 })
                            ),
                        },
                        'dave'
                    ),
                expectedLive: (liveCount) => liveCount,
            },
            {
                name: 'snapshot chunks to a late opener',
                run: (board) => board.network.join('carol').sync.requestSync(),
                expectedLive: (liveCount) => liveCount,
            },
        ];
        const states = [
            ['well under the cap', 1_000],
            ['exactly at the cap', maxElements],
            ['a batch that would cross the cap', maxElements - changedCount / 2],
        ] as const;

        it.each(
            events.flatMap((event) =>
                states.map(([state, liveCount]) => [event.name, state, liveCount, event] as const)
            )
        )(
            '%s, %s: every peer keeps the same board and nobody asks for a snapshot',
            (_, __, liveCount, event) => {
                const board = openBoard(liveCount, tombstoneCount);
                event.run(board);
                board.network.runFor(60_000);

                const editedCount = board.alice.sync.getElements().filter(({ x }) => x === 1).length;
                expect(new Set(board.network.sceneFingerprints()).size).toBe(1);
                expect(board.network.syncRequests().map(({ sender }) => sender)).toEqual(
                    event.name.includes('snapshot') ? ['carol'] : []
                );
                expect(countLive(board.alice.sync)).toBe(event.expectedLive(liveCount));
                expect(editedCount).toBe(event.name.includes('edits') ? changedCount : 0);
                board.network.dispose();
            },
            30_000
        );

        it('removes a shape drawn at the cap from its author editor and reports the full board', () => {
            const board = openBoard(maxElements, 0, ['alice', 'bob', 'carol']);
            const extra = shapeAt(board.end);
            board.draw([...board.editor.getElements(), extra]);
            board.network.runFor(120_000);

            expect(new Set(board.network.sceneFingerprints()).size).toBe(1);
            expect(board.network.syncRequests()).toEqual([]);
            expect(board.alice.sync.getElements().map(({ id }) => id)).not.toContain(extra.id);
            expect(board.editor.getElements().map(({ id }) => id)).not.toContain(extra.id);
            expect(board.alice.onBoardFull).toHaveBeenCalledTimes(1);
            board.network.dispose();
        }, 30_000);

        it('returns a shape revived by undo at the cap to its tombstone in the author editor', () => {
            const board = openBoard(maxElements, 1);
            const [tombstone] = board.editor.getElements();
            board.editElements(new Set([tombstone.id]), { isDeleted: false });
            board.network.runFor(60_000);

            expect(board.editor.getElements()[0]).toBe(tombstone);
            expect(countLive(board.alice.sync)).toBe(maxElements);
            expect(new Set(board.network.sceneFingerprints()).size).toBe(1);
            expect(board.network.syncRequests()).toEqual([]);
            expect(board.alice.onBoardFull).toHaveBeenCalledTimes(1);
            board.network.dispose();
        }, 30_000);

        it('keeps a paste that crosses the cap up to the cap on every peer and in the author editor', () => {
            const board = openBoard(maxElements - 200, 0);
            const pasted = shapesAt(board.end, 201);
            board.draw([...board.editor.getElements(), ...pasted]);
            board.network.runFor(60_000);

            expect(new Set(board.network.sceneFingerprints()).size).toBe(1);
            expect(board.network.syncRequests()).toEqual([]);
            expect(countLive(board.others[0].sync)).toBe(maxElements);
            expect(countLive(board.alice.sync)).toBe(maxElements);
            expect(board.alice.sync.getElements().map(({ id }) => id)).not.toContain(pasted.at(-1)?.id);
            expect(board.editor.getElements().map(({ id }) => id)).toEqual(
                board.alice.sync.getElements().map(({ id }) => id)
            );
            expect(board.alice.onBoardFull).toHaveBeenCalledTimes(1);
            board.network.dispose();
        }, 30_000);

        it('converges when undoing a clear would revive more shapes than the cap, late opener included', () => {
            const board = openBoard(4_000, 0);
            const cleared = new Set(board.editor.getElements().map(({ id }) => id));
            board.editElements(cleared, { isDeleted: true });
            board.network.runFor(1_000);
            board.addShapes(shapesAt(board.end, 2_000));
            board.network.runFor(1_000);
            board.editElements(cleared, { isDeleted: false });
            board.network.runFor(1_000);
            board.network.join('carol').sync.requestSync();
            board.network.runFor(120_000);

            expect(new Set(board.network.sceneFingerprints()).size).toBe(1);
            expect(board.network.syncRequests().map(({ sender }) => sender)).toEqual(['carol']);
            expect(countLive(board.alice.sync)).toBe(maxElements);
            board.network.dispose();
        }, 30_000);
    });

    describe('content too large to send', () => {
        const maxChangeBytes = 256 * 1024;
        const serializedBytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
        const textAt = (position: number, text: string) =>
            makeElement({
                id: `text-${position}`,
                type: 'text',
                index: fractionalIndex(position),
                versionNonce: nextNonce(),
                text,
                originalText: text,
            });
        const overLimitText = 'x'.repeat(200 * 1024);
        const sentIds = (board: ReturnType<typeof openBoard>) =>
            board.network.delivered.flatMap(({ event }) =>
                event.kind === 'update' ? event.elements.map(({ id }) => id) : []
            );
        const peerTexts = (board: ReturnType<typeof openBoard>, id: string) =>
            [board.alice, ...board.others].map(({ sync }) => sync.getElements().find((element) => element.id === id));

        it('keeps a new text over 256 KB out of its author scene and editor, sends nothing and warns once', () => {
            const board = openBoard(1, 0);
            const text = textAt(board.end, overLimitText);
            expect(serializedBytes(text)).toBeGreaterThan(maxChangeBytes);

            board.draw([...board.editor.getElements(), text]);
            board.network.runFor(60_000);

            expect(board.editor.getElements().map(({ id }) => id)).not.toContain(text.id);
            expect(board.alice.sync.getElements().map(({ id }) => id)).not.toContain(text.id);
            expect(sentIds(board)).not.toContain(text.id);
            expect(board.alice.onContentTooLarge).toHaveBeenCalledTimes(1);
            expect(board.alice.onBoardFull).not.toHaveBeenCalled();
            expect(new Set(board.network.sceneFingerprints()).size).toBe(1);
            expect(board.network.syncRequests()).toEqual([]);
            board.network.dispose();
        });

        it('returns a text edited to over 256 KB to its last sent version in the editor and on every peer', () => {
            const board = openBoard(1, 0);
            const text = textAt(board.end, 'hello');
            board.draw([...board.editor.getElements(), text]);
            board.network.runFor(1_000);

            board.editElements(new Set([text.id]), { text: overLimitText, originalText: overLimitText });
            board.network.runFor(60_000);

            expect(board.editor.getElements().find(({ id }) => id === text.id)).toMatchObject({
                text: 'hello',
                version: text.version,
            });
            expect(peerTexts(board, text.id).map((element) => element?.version)).toEqual([text.version, text.version]);
            expect(board.alice.onContentTooLarge).toHaveBeenCalledTimes(1);
            expect(new Set(board.network.sceneFingerprints()).size).toBe(1);
            expect(board.network.syncRequests()).toEqual([]);
            board.network.dispose();
        });

        it('refuses a paste of new shapes adding over 256 KB in full, and lets a smaller paste through', () => {
            const board = openBoard(1, 0);
            const largePaste = shapesAt(board.end, 1_000);
            const smallPaste = shapesAt(board.end + 1_000, 100);
            expect(serializedBytes(largePaste)).toBeGreaterThan(maxChangeBytes);
            expect(serializedBytes(smallPaste)).toBeLessThan(maxChangeBytes);

            board.draw([...board.editor.getElements(), ...largePaste]);
            board.network.runFor(1_000);

            expect(board.editor.getElements()).toHaveLength(1);
            expect(countLive(board.alice.sync)).toBe(1);
            expect(countLive(board.others[0].sync)).toBe(1);

            board.draw([...board.editor.getElements(), ...smallPaste]);
            board.network.runFor(60_000);

            expect(board.editor.getElements()).toHaveLength(101);
            expect(countLive(board.alice.sync)).toBe(101);
            expect(countLive(board.others[0].sync)).toBe(101);
            expect(board.alice.onContentTooLarge).toHaveBeenCalledTimes(1);
            expect(new Set(board.network.sceneFingerprints()).size).toBe(1);
            expect(board.network.syncRequests()).toEqual([]);
            board.network.dispose();
        });

        it('lets its author shorten and delete a text over 256 KB received from another client', () => {
            const board = openBoard(1, 0);
            const text = textAt(board.end, overLimitText);
            board.network.broadcast({ kind: 'update', elements: [text] }, 'dave');
            const shortened = overLimitText.slice(10);

            board.editElements(new Set([text.id]), { text: shortened, originalText: shortened });
            board.network.runFor(1_000);

            expect(peerTexts(board, text.id).map((element) => element?.type === 'text' && element.text)).toEqual([
                shortened,
                shortened,
            ]);

            board.editElements(new Set([text.id]), { isDeleted: true });
            board.network.runFor(60_000);

            expect(peerTexts(board, text.id).map((element) => element?.isDeleted)).toEqual([true, true]);
            expect(board.alice.onContentTooLarge).not.toHaveBeenCalled();
            expect(new Set(board.network.sceneFingerprints()).size).toBe(1);
            expect(board.network.syncRequests()).toEqual([]);
            board.network.dispose();
        });

        it('lets its author delete a text over 256 KB whose new random nonce has more digits', () => {
            const board = openBoard(1, 0);
            const text = { ...textAt(board.end, overLimitText), versionNonce: 12_345_678 };
            board.network.broadcast({ kind: 'update', elements: [text] }, 'dave');
            const deleted = { ...text, isDeleted: true, version: text.version + 1, versionNonce: 1_987_654_321 };
            expect(serializedBytes(deleted)).toBeGreaterThan(serializedBytes(text));

            board.draw(board.editor.getElements().map((element) => (element.id === text.id ? deleted : element)));
            board.network.runFor(60_000);

            expect(peerTexts(board, text.id).map((element) => element?.isDeleted)).toEqual([true, true]);
            expect(board.alice.onContentTooLarge).not.toHaveBeenCalled();
            expect(new Set(board.network.sceneFingerprints()).size).toBe(1);
            expect(board.network.syncRequests()).toEqual([]);
            board.network.dispose();
        });

        it('returns a text deleted with over 256 KB of content to its last sent version', () => {
            const board = openBoard(1, 0);
            const text = textAt(board.end, 'hello');
            board.draw([...board.editor.getElements(), text]);
            board.network.runFor(1_000);
            const whitespace = ' '.repeat(200 * 1024);
            expect(serializedBytes({ ...text, text: whitespace, originalText: whitespace })).toBeGreaterThan(
                maxChangeBytes
            );

            board.editElements(new Set([text.id]), { text: whitespace, originalText: whitespace, isDeleted: true });
            board.network.runFor(60_000);

            expect(board.editor.getElements().find(({ id }) => id === text.id)).toMatchObject({
                text: 'hello',
                isDeleted: false,
                version: text.version,
            });
            expect(peerTexts(board, text.id).map((element) => element?.version)).toEqual([text.version, text.version]);
            expect(board.alice.onContentTooLarge).toHaveBeenCalledTimes(1);
            expect(new Set(board.network.sceneFingerprints()).size).toBe(1);
            expect(board.network.syncRequests()).toEqual([]);
            board.network.dispose();
        });

        it('lets edits and undo revivals of 1,000 shapes through in one change each', () => {
            const board = openBoard(1_000, 1_000);
            const tombstoneIds = new Set(shapesAt(0, 1_000).map(({ id }) => id));
            const liveIds = new Set(shapesAt(1_000, 1_000).map(({ id }) => id));

            board.editElements(liveIds, { x: 1 });
            board.editElements(tombstoneIds, { isDeleted: false });
            board.network.runFor(60_000);

            expect(countLive(board.alice.sync)).toBe(2_000);
            expect(countLive(board.others[0].sync)).toBe(2_000);
            expect(board.others[0].sync.getElements().filter(({ x }) => x === 1)).toHaveLength(1_000);
            expect(board.alice.onContentTooLarge).not.toHaveBeenCalled();
            expect(new Set(board.network.sceneFingerprints()).size).toBe(1);
            expect(board.network.syncRequests()).toEqual([]);
            board.network.dispose();
        });
    });

    describe('with the editor attached', () => {
        it('reconciles remote updates into the editor outside of local undo', () => {
            const editor = createFakeEditor();
            sync.attachEditor(editor.api);
            fake.receive({ kind: 'update', elements: [makeElement({ id: 'remote', version: 3 })] });
            fake.receive({ kind: 'update', elements: [makeElement({ id: 'remote', version: 2, x: 99 })] });

            expect(editor.getElements().map(({ id, version, x }) => [id, version, x])).toEqual([['remote', 3, 0]]);
            expect(editor.captureUpdates.every((capture) => capture === 'NEVER')).toBe(true);
        });

        it('pushes newer elements the editor missed while it was loading', () => {
            fake.receive({ kind: 'update', elements: [makeElement({ id: 'remote', version: 3 })] });
            const editor = createFakeEditor();
            sync.attachEditor(editor.api);
            sync.handleEditorChange([], idleAppState);

            expect(editor.getElements().map(({ id }) => id)).toEqual(['remote']);
        });

        it('shows remote cursors as collaborators and hides them after 5 seconds of silence', () => {
            const editor = createFakeEditor();
            sync.attachEditor(editor.api);
            fake.receive({ kind: 'cursor', x: 10, y: 20, tool: 'pointer', button: 'up' }, 'bob');

            expect(editor.getCollaborators().get('bob')).toMatchObject({
                username: 'bob',
                pointer: { x: 10, y: 20, tool: 'pointer' },
                button: 'up',
            });
            expect(sync.getDebugState().collaboratorIdentities).toEqual(['bob']);
            vi.advanceTimersByTime(4_999);
            expect(sync.getDebugState().collaboratorIdentities).toEqual(['bob']);
            vi.advanceTimersByTime(1);
            expect(editor.getCollaborators().size).toBe(0);
            expect(sync.getDebugState().collaboratorIdentities).toEqual([]);
        });
    });

    it('throttles local pointer updates to one cursor event per 80 ms with the latest position', () => {
        sync.handlePointerUpdate({ pointer: { x: 1, y: 1, tool: 'pointer' }, button: 'up' });
        sync.handlePointerUpdate({ pointer: { x: 2, y: 2, tool: 'pointer' }, button: 'up' });
        sync.handlePointerUpdate({ pointer: { x: 3, y: 3, tool: 'laser' }, button: 'down' });
        vi.advanceTimersByTime(80);

        expect(
            fake
                .sentOfKind('cursor')
                .map(({ event, channel, destinations }) => [event.x, event.tool, channel, destinations])
        ).toEqual([
            [1, 'pointer', 'unreliable', ['dave', 'bob', 'carol']],
            [3, 'laser', 'unreliable', ['dave', 'bob', 'carol']],
        ]);
    });
});
