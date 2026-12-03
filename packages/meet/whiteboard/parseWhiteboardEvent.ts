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

const isElementVersion = (value: unknown): value is [string, number, number] =>
    Array.isArray(value) &&
    value.length === 3 &&
    typeof value[0] === 'string' &&
    isFiniteNumber(value[1]) &&
    isFiniteNumber(value[2]);

const isString = (value: unknown): value is string => typeof value === 'string';

const isListOf = <Item>(value: unknown, isItem: (item: unknown) => item is Item): value is Item[] =>
    Array.isArray(value) && value.every(isItem);

const isWellFormedElement = (value: unknown): value is ExcalidrawElement =>
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.type === 'string' &&
    isFiniteNumber(value.version) &&
    isFiniteNumber(value.versionNonce) &&
    (value.index === undefined || value.index === null || typeof value.index === 'string') &&
    (value.points === undefined || isPointList(value.points));

const parseElements = (value: unknown): ExcalidrawElement[] | null => {
    if (!isListOf(value, isWellFormedElement) || value.length > WHITEBOARD_LIMITS.maxElementsPerEvent) {
        return null;
    }
    const sentElements = new Map(value.map((element) => [element.id, element]));
    // restoreElements re-indexes and bumps the version of elements whose index doesn't ascend within the batch, but a
    // batch is only a slice of the scene: rewriting the sender's index and version would leave peers unable to converge.
    const elements = restoreElements(value, null).filter(isReceivableElement);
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
    if (!isRecord(value)) {
        return null;
    }
    const mayHoldWholeScene = value.kind === 'snapshot' || value.kind === 'syncRequest';
    if (!mayHoldWholeScene && payloadBytes > WHITEBOARD_LIMITS.maxEventBytes) {
        return null;
    }
    switch (value.kind) {
        case 'update': {
            const elements = parseElements(value.elements);
            return elements && { kind: 'update', elements };
        }
        case 'snapshot': {
            const { wanted } = value;
            const elements = parseElements(value.elements);
            if (!elements || !isListOf(wanted, isString)) {
                return null;
            }
            return { kind: 'snapshot', elements, wanted };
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
            return { kind: 'stroke', id, version, fromIndex: fromIndex as number, points };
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
            return { kind: 'cursor', x, y, tool, button };
        }
        case 'sceneFingerprint':
            return isFiniteNumber(value.fingerprint)
                ? { kind: 'sceneFingerprint', fingerprint: value.fingerprint }
                : null;
        case 'syncRequest':
            return isListOf(value.versions, isElementVersion)
                ? { kind: 'syncRequest', versions: value.versions }
                : null;
        default:
            return null;
    }
};
