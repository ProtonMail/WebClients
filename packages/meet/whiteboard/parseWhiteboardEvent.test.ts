import { describe, expect, it, vi } from 'vitest';

import { parseWhiteboardEvent } from './parseWhiteboardEvent';
import { WHITEBOARD_LIMITS } from './types';

vi.hoisted(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({})) as unknown as HTMLCanvasElement['getContext'];
});

const rectangle = { id: 'shape', type: 'rectangle', version: 1, versionNonce: 1, index: 'a0', width: 10, height: 10 };

const padded = (event: object, length: number) => {
    const json = JSON.stringify({ ...event, padding: '' });
    return JSON.stringify({ ...event, padding: 'x'.repeat(length - json.length) });
};

describe('parseWhiteboardEvent', () => {
    it('parses every event kind', () => {
        expect(parseWhiteboardEvent('{"kind":"syncRequest","versions":[["shape",2,7]]}')).toEqual({
            kind: 'syncRequest',
            versions: [['shape', 2, 7]],
        });
        expect(parseWhiteboardEvent('{"kind":"sceneFingerprint","fingerprint":42}')).toEqual({
            kind: 'sceneFingerprint',
            fingerprint: 42,
        });
        expect(parseWhiteboardEvent('{"kind":"cursor","x":1,"y":2,"tool":"laser","button":"down"}')).toEqual({
            kind: 'cursor',
            x: 1,
            y: 2,
            tool: 'laser',
            button: 'down',
        });
        expect(parseWhiteboardEvent('{"kind":"stroke","id":"s","version":3,"fromIndex":2,"points":[[1,2]]}')).toEqual({
            kind: 'stroke',
            id: 's',
            version: 3,
            fromIndex: 2,
            points: [[1, 2]],
        });
        expect(
            parseWhiteboardEvent(JSON.stringify({ kind: 'snapshot', elements: [rectangle], wanted: ['other'] }))
        ).toMatchObject({
            kind: 'snapshot',
            elements: [{ id: 'shape', type: 'rectangle' }],
            wanted: ['other'],
        });
    });

    it.each([
        ['not JSON', '{'],
        ['a non-object', '[]'],
        ['an unknown kind', '{"kind":"chat"}'],
        ['a cursor with an unknown tool', '{"kind":"cursor","x":1,"y":2,"tool":"pen","button":"up"}'],
        ['a scene fingerprint that is not a number', '{"kind":"sceneFingerprint","fingerprint":"1"}'],
        [
            'a stroke with a non-numeric point',
            '{"kind":"stroke","id":"s","version":1,"fromIndex":0,"points":[[1,"2"]]}',
        ],
        [
            'a stroke with a non-finite point',
            '{"kind":"stroke","id":"s","version":1,"fromIndex":0,"points":[[1e999,2]]}',
        ],
        [
            'a stroke with a three-number point',
            '{"kind":"stroke","id":"s","version":1,"fromIndex":0,"points":[[1,2,3]]}',
        ],
        ['a stroke with a negative start index', '{"kind":"stroke","id":"s","version":1,"fromIndex":-1,"points":[]}'],
        ['an update without elements', '{"kind":"update"}'],
        ['a sync request without versions', '{"kind":"syncRequest"}'],
        ['a sync request with a numeric id', '{"kind":"syncRequest","versions":[[1,2,3]]}'],
        ['a sync request with a version that is not a number', '{"kind":"syncRequest","versions":[["s","2",3]]}'],
        ['a sync request with a non-finite nonce', '{"kind":"syncRequest","versions":[["s",2,1e999]]}'],
        ['a sync request with a version missing its nonce', '{"kind":"syncRequest","versions":[["s",2]]}'],
        ['a sync request with versions keyed by id', '{"kind":"syncRequest","versions":{"s":[2,3]}}'],
        ['a snapshot without the wanted list', JSON.stringify({ kind: 'snapshot', elements: [rectangle] })],
        ['a snapshot wanting a numeric id', JSON.stringify({ kind: 'snapshot', elements: [rectangle], wanted: [1] })],
        [
            'an update with an element missing its version',
            JSON.stringify({ kind: 'update', elements: [{ ...rectangle, version: undefined }] }),
        ],
        [
            'an update with malformed element points',
            JSON.stringify({ kind: 'update', elements: [{ ...rectangle, points: [[1, null]] }] }),
        ],
    ])('rejects %s', (_, payload) => {
        expect(parseWhiteboardEvent(payload)).toBeNull();
    });

    it('accepts elements up to the per-event bound', () => {
        const createElements = (count: number) =>
            Array.from({ length: count }, (_, index) => ({ ...rectangle, id: `shape-${index}`, index: null }));
        const parseSnapshot = (elements: object[]) =>
            parseWhiteboardEvent(JSON.stringify({ kind: 'snapshot', elements, wanted: [] }));

        const atBound = parseSnapshot(createElements(WHITEBOARD_LIMITS.maxElementsPerEvent));
        expect(atBound?.kind === 'snapshot' && atBound.elements).toHaveLength(WHITEBOARD_LIMITS.maxElementsPerEvent);
        expect(parseSnapshot(createElements(WHITEBOARD_LIMITS.maxElementsPerEvent + 1))).toBeNull();
    });

    it('accepts more versions and wanted ids than the per-event element bound', () => {
        const ids = Array.from({ length: WHITEBOARD_LIMITS.maxElementsPerEvent + 1 }, (_, index) => `shape-${index}`);
        const syncRequest = { kind: 'syncRequest', versions: ids.map((id) => [id, 1, 1]) };
        const snapshot = { kind: 'snapshot', elements: [], wanted: ids };

        expect(parseWhiteboardEvent(JSON.stringify(syncRequest))).toEqual(syncRequest);
        expect(parseWhiteboardEvent(JSON.stringify(snapshot))).toEqual(snapshot);
    });

    it('accepts snapshots and sync requests up to the snapshot limit and other events up to the event limit', () => {
        const update = { kind: 'update', elements: [rectangle] };
        const snapshot = { kind: 'snapshot', elements: [rectangle], wanted: [] };
        const syncRequest = { kind: 'syncRequest', versions: [] };

        expect(parseWhiteboardEvent(padded(update, WHITEBOARD_LIMITS.maxEventBytes))).not.toBeNull();
        expect(parseWhiteboardEvent(padded(update, WHITEBOARD_LIMITS.maxEventBytes + 1))).toBeNull();
        expect(parseWhiteboardEvent(padded(snapshot, WHITEBOARD_LIMITS.maxSnapshotBytes))).not.toBeNull();
        expect(parseWhiteboardEvent(padded(snapshot, WHITEBOARD_LIMITS.maxSnapshotBytes + 1))).toBeNull();
        expect(parseWhiteboardEvent(padded(syncRequest, WHITEBOARD_LIMITS.maxSnapshotBytes))).not.toBeNull();
        expect(parseWhiteboardEvent(padded(syncRequest, WHITEBOARD_LIMITS.maxSnapshotBytes + 1))).toBeNull();
    });

    it('keeps the sender index and version of elements listed out of index order or sharing an index', () => {
        const event = parseWhiteboardEvent(
            JSON.stringify({
                kind: 'update',
                elements: [
                    { ...rectangle, id: 'top', index: 'a2', version: 2, versionNonce: 5 },
                    { ...rectangle, id: 'bottom', index: 'a1', version: 2, versionNonce: 6 },
                    { ...rectangle, id: 'concurrent', index: 'a1', version: 3, versionNonce: 7 },
                ],
            })
        );

        expect(
            event?.kind === 'update' &&
                Object.fromEntries(
                    event.elements.map(({ id, index, version, versionNonce }) => [id, [index, version, versionNonce]])
                )
        ).toEqual({ top: ['a2', 2, 5], bottom: ['a1', 2, 6], concurrent: ['a1', 3, 7] });
    });

    it('drops embedded content and strips links and custom data from elements', () => {
        const event = parseWhiteboardEvent(
            JSON.stringify({
                kind: 'update',
                elements: [
                    { ...rectangle, link: 'https://example.com', customData: { tracking: 'id' } },
                    ...['image', 'embeddable', 'iframe', 'magicframe'].map((type, index) => ({
                        ...rectangle,
                        id: type,
                        type,
                        index: `a${index + 1}`,
                    })),
                ],
            })
        );

        expect(event?.kind === 'update' && event.elements).toEqual([
            expect.objectContaining({ id: 'shape', type: 'rectangle', link: null }),
        ]);
        expect(event?.kind === 'update' && event.elements[0]).not.toHaveProperty('customData');
    });
});
