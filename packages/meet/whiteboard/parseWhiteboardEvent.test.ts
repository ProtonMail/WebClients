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
        expect(parseWhiteboardEvent('{"kind":"syncRequest","boardId":"b"}')).toEqual({
            kind: 'syncRequest',
            boardId: 'b',
        });
        expect(parseWhiteboardEvent('{"kind":"sceneFingerprint","boardId":"b","fingerprint":42}')).toEqual({
            kind: 'sceneFingerprint',
            boardId: 'b',
            fingerprint: 42,
        });
        expect(
            parseWhiteboardEvent('{"kind":"cursor","boardId":"b","x":1,"y":2,"tool":"laser","button":"down"}')
        ).toEqual({ kind: 'cursor', boardId: 'b', x: 1, y: 2, tool: 'laser', button: 'down' });
        expect(
            parseWhiteboardEvent('{"kind":"stroke","boardId":"b","id":"s","version":3,"fromIndex":2,"points":[[1,2]]}')
        ).toEqual({ kind: 'stroke', boardId: 'b', id: 's', version: 3, fromIndex: 2, points: [[1, 2]] });
        expect(
            parseWhiteboardEvent(JSON.stringify({ kind: 'snapshot', boardId: 'b', elements: [rectangle] }))
        ).toMatchObject({ kind: 'snapshot', boardId: 'b', elements: [{ id: 'shape', type: 'rectangle' }] });
    });

    it.each([
        ['not JSON', '{'],
        ['a non-object', '[]'],
        ['an unknown kind', '{"kind":"chat","boardId":"b"}'],
        ['a missing board id', '{"kind":"syncRequest"}'],
        ['a cursor with an unknown tool', '{"kind":"cursor","boardId":"b","x":1,"y":2,"tool":"pen","button":"up"}'],
        ['a scene fingerprint that is not a number', '{"kind":"sceneFingerprint","boardId":"b","fingerprint":"1"}'],
        [
            'a stroke with a non-numeric point',
            '{"kind":"stroke","boardId":"b","id":"s","version":1,"fromIndex":0,"points":[[1,"2"]]}',
        ],
        [
            'a stroke with a non-finite point',
            '{"kind":"stroke","boardId":"b","id":"s","version":1,"fromIndex":0,"points":[[1e999,2]]}',
        ],
        [
            'a stroke with a three-number point',
            '{"kind":"stroke","boardId":"b","id":"s","version":1,"fromIndex":0,"points":[[1,2,3]]}',
        ],
        [
            'a stroke with a negative start index',
            '{"kind":"stroke","boardId":"b","id":"s","version":1,"fromIndex":-1,"points":[]}',
        ],
        ['an update without elements', '{"kind":"update","boardId":"b"}'],
        [
            'an update with an element missing its version',
            JSON.stringify({ kind: 'update', boardId: 'b', elements: [{ ...rectangle, version: undefined }] }),
        ],
        [
            'an update with malformed element points',
            JSON.stringify({ kind: 'update', boardId: 'b', elements: [{ ...rectangle, points: [[1, null]] }] }),
        ],
    ])('rejects %s', (_, payload) => {
        expect(parseWhiteboardEvent(payload)).toBeNull();
    });

    it('accepts elements up to the per-event bound', () => {
        const createElements = (count: number) =>
            Array.from({ length: count }, (_, index) => ({ ...rectangle, id: `shape-${index}`, index: null }));
        const parseSnapshot = (elements: object[]) =>
            parseWhiteboardEvent(JSON.stringify({ kind: 'snapshot', boardId: 'b', elements }));

        const atBound = parseSnapshot(createElements(WHITEBOARD_LIMITS.maxElementsPerEvent));
        expect(atBound?.kind === 'snapshot' && atBound.elements).toHaveLength(WHITEBOARD_LIMITS.maxElementsPerEvent);
        expect(parseSnapshot(createElements(WHITEBOARD_LIMITS.maxElementsPerEvent + 1))).toBeNull();
    });

    it('accepts snapshots up to the snapshot limit and other events up to the event limit', () => {
        const update = { kind: 'update', boardId: 'b', elements: [rectangle] };
        const snapshot = { kind: 'snapshot', boardId: 'b', elements: [rectangle] };

        expect(parseWhiteboardEvent(padded(update, WHITEBOARD_LIMITS.maxEventBytes))).not.toBeNull();
        expect(parseWhiteboardEvent(padded(update, WHITEBOARD_LIMITS.maxEventBytes + 1))).toBeNull();
        expect(parseWhiteboardEvent(padded(snapshot, WHITEBOARD_LIMITS.maxSnapshotBytes))).not.toBeNull();
        expect(parseWhiteboardEvent(padded(snapshot, WHITEBOARD_LIMITS.maxSnapshotBytes + 1))).toBeNull();
    });

    it('keeps the sender index and version of elements listed out of index order or sharing an index', () => {
        const event = parseWhiteboardEvent(
            JSON.stringify({
                kind: 'update',
                boardId: 'b',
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
                boardId: 'b',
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
