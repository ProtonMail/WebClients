import { isInvisiblySmallElement, restoreElements } from '@excalidraw/excalidraw';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';

import { WHITEBOARD_LIMITS, type WhiteboardEvent } from './types';

const blockedElementTypes = new Set<string>(['image', 'embeddable', 'iframe', 'magicframe']);

export const isBlockedElement = (element: ExcalidrawElement) => blockedElementTypes.has(element.type);

/** Every receiver drops any other element, so a scene holding one never hashes like theirs. */
export const isReceivableElement = (element: ExcalidrawElement) =>
    !isBlockedElement(element) && !isInvisiblySmallElement(element);

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const isPoint = (value: unknown): value is [number, number] =>
    Array.isArray(value) && value.length === 2 && isFiniteNumber(value[0]) && isFiniteNumber(value[1]);

const isPointList = (value: unknown): value is [number, number][] => Array.isArray(value) && value.every(isPoint);

const isWellFormedElement = (value: unknown) =>
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.type === 'string' &&
    isFiniteNumber(value.version) &&
    isFiniteNumber(value.versionNonce) &&
    (value.index === undefined || value.index === null || typeof value.index === 'string') &&
    (value.points === undefined || isPointList(value.points));

const parseElements = (value: unknown): ExcalidrawElement[] | null => {
    if (
        !Array.isArray(value) ||
        value.length > WHITEBOARD_LIMITS.maxElementsPerEvent ||
        !value.every(isWellFormedElement)
    ) {
        return null;
    }
    const sentElements = new Map((value as ExcalidrawElement[]).map((element) => [element.id, element]));
    // restoreElements re-indexes and bumps the version of elements whose index doesn't ascend within the batch, but a
    // batch is only a slice of the scene: rewriting the sender's index and version would leave peers unable to converge.
    const elements = restoreElements(value as ExcalidrawElement[], null).filter(isReceivableElement);
    return elements.map(({ customData, ...element }) => {
        const sent = sentElements.get(element.id) ?? element;
        return {
            ...element,
            index: sent.index ?? element.index,
            version: sent.version,
            versionNonce: sent.versionNonce,
            link: null,
        };
    });
};

export const parseWhiteboardEvent = (payload: string): WhiteboardEvent | null => {
    const payloadBytes = new TextEncoder().encode(payload).byteLength;
    if (payloadBytes > WHITEBOARD_LIMITS.maxSnapshotBytes) {
        return null;
    }
    let value: unknown;
    try {
        value = JSON.parse(payload);
    } catch {
        return null;
    }
    if (!isRecord(value) || typeof value.boardId !== 'string') {
        return null;
    }
    if (value.kind !== 'snapshot' && payloadBytes > WHITEBOARD_LIMITS.maxEventBytes) {
        return null;
    }
    const { boardId } = value;
    switch (value.kind) {
        case 'update':
        case 'snapshot': {
            const elements = parseElements(value.elements);
            return elements && { kind: value.kind, boardId, elements };
        }
        case 'stroke': {
            const { id, version, fromIndex, points } = value;
            if (
                typeof id !== 'string' ||
                !isFiniteNumber(version) ||
                !Number.isInteger(fromIndex) ||
                (fromIndex as number) < 0 ||
                !isPointList(points)
            ) {
                return null;
            }
            return { kind: 'stroke', boardId, id, version, fromIndex: fromIndex as number, points };
        }
        case 'cursor': {
            const { x, y, tool, button } = value;
            if (
                !isFiniteNumber(x) ||
                !isFiniteNumber(y) ||
                (tool !== 'pointer' && tool !== 'laser') ||
                (button !== 'up' && button !== 'down')
            ) {
                return null;
            }
            return { kind: 'cursor', boardId, x, y, tool, button };
        }
        case 'sceneFingerprint':
            return isFiniteNumber(value.fingerprint)
                ? { kind: 'sceneFingerprint', boardId, fingerprint: value.fingerprint }
                : null;
        case 'syncRequest':
            return { kind: 'syncRequest', boardId };
        default:
            return null;
    }
};
