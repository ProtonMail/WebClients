import { CaptureUpdateAction, hashElementsVersion, newElementWith, reconcileElements } from '@excalidraw/excalidraw';
import type { RemoteExcalidrawElement } from '@excalidraw/excalidraw/data/reconcile';
import type { ExcalidrawElement, ExcalidrawFreeDrawElement } from '@excalidraw/excalidraw/element/types';
import type { AppState, Collaborator, ExcalidrawImperativeAPI, SocketId } from '@excalidraw/excalidraw/types';

import { SECOND } from '@proton/shared/lib/constants';
import { wait } from '@proton/shared/lib/helpers/promise';
import randomIntFromInterval from '@proton/utils/randomIntFromInterval';

import { isBlockedElement, isReceivableElement, parseWhiteboardEvent } from './parseWhiteboardEvent';
import {
    WHITEBOARD_LIMITS,
    type WhiteboardChannel,
    type WhiteboardEvent,
    type WhiteboardSync,
    type WhiteboardSyncOptions,
} from './types';

const throttleMilliseconds = 80;
const staleMilliseconds = 5 * SECOND;
const mismatchesBeforeSync = 3;
const maxStrokePointBytes = 800;
const maxPreviewPoints = 50_000;
const maxUpdateElementBytes = 256 * 1024;
const maxSnapshotElementBytes = WHITEBOARD_LIMITS.maxSnapshotBytes - 1_000;
const textEncoder = new TextEncoder();

type FreeDrawPoint = ExcalidrawFreeDrawElement['points'][number];

const createThrottle = (intervalMilliseconds: number, task: () => void) => {
    let lastRun = -Infinity;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
        timeout = undefined;
        lastRun = Date.now();
        task();
    };
    return {
        schedule: () => {
            if (timeout !== undefined) {
                return;
            }
            const wait = lastRun + intervalMilliseconds - Date.now();
            if (wait <= 0) {
                run();
            } else {
                timeout = setTimeout(run, wait);
            }
        },
        cancel: () => clearTimeout(timeout),
    };
};

const getSerializedBytes = (item: unknown) => textEncoder.encode(JSON.stringify(item)).byteLength;

const splitBySerializedSize = <Item>(items: readonly Item[], maxBytes: number, maxItems = Infinity): Item[][] => {
    const chunks: Item[][] = [];
    let chunk: Item[] = [];
    let chunkBytes = 0;
    for (const item of items) {
        const itemBytes = getSerializedBytes(item) + 1;
        if (chunk.length >= maxItems || (chunk.length > 0 && chunkBytes + itemBytes > maxBytes)) {
            chunks.push(chunk);
            chunk = [];
            chunkBytes = 0;
        }
        chunk.push(item);
        chunkBytes += itemBytes;
    }
    if (chunk.length > 0) {
        chunks.push(chunk);
    }
    return chunks;
};

const compareByIndex = (first: ExcalidrawElement, second: ExcalidrawElement) => {
    const firstKey = first.index ?? '';
    const secondKey = second.index ?? '';
    if (firstKey !== secondKey) {
        return firstKey < secondKey ? -1 : 1;
    }
    return first.id < second.id ? -1 : 1;
};

const isLive = (element: ExcalidrawElement | undefined) => element !== undefined && !element.isDeleted;

const admitLocalChanges = (
    scene: ReadonlyMap<string, ExcalidrawElement>,
    changes: readonly ExcalidrawElement[]
): ExcalidrawElement[] => {
    let liveCount = 0;
    for (const element of scene.values()) {
        liveCount += Number(!element.isDeleted);
    }
    for (const change of changes) {
        liveCount -= Number(!isLive(change) && isLive(scene.get(change.id)));
    }
    const madeLive = changes.filter((change) => isLive(change) && !isLive(scene.get(change.id))).sort(compareByIndex);
    const refused = new Set(madeLive.slice(Math.max(0, WHITEBOARD_LIMITS.maxElements - liveCount)));
    return changes.filter((change) => !refused.has(change));
};

const findIdsPastCapByIndex = (
    scene: ReadonlyMap<string, ExcalidrawElement>,
    changes: readonly ExcalidrawElement[]
): Set<string> => {
    const changed = new Map(scene);
    for (const change of changes) {
        changed.set(change.id, change);
    }
    const live = [...changed.values()].filter(isLive);
    if (live.length <= WHITEBOARD_LIMITS.maxElements) {
        return new Set();
    }
    return new Set(
        live
            .sort(compareByIndex)
            .slice(WHITEBOARD_LIMITS.maxElements)
            .map(({ id }) => id)
    );
};

const withBookkeepingOf = (element: ExcalidrawElement, change: ExcalidrawElement) => ({
    ...element,
    isDeleted: change.isDeleted,
    version: change.version,
    versionNonce: change.versionNonce,
    updated: change.updated,
});

/**
 * Only the sender refuses: a receiver refusing what an older sender keeps would resync with it forever. An element over
 * the limit is refused only when new or its content grew (the random versionNonce alone can lengthen it), so one
 * admitted earlier can still be edited or deleted.
 */
const findOversizedChanges = (
    scene: ReadonlyMap<string, ExcalidrawElement>,
    changes: readonly ExcalidrawElement[]
): Set<ExcalidrawElement> => {
    const oversized = new Set<ExcalidrawElement>();
    const added: ExcalidrawElement[] = [];
    let addedBytes = 0;
    for (const change of changes) {
        const known = scene.get(change.id);
        if (change.version === known?.version) {
            continue;
        }
        const bytes = getSerializedBytes(change);
        if (!known && isLive(change)) {
            added.push(change);
            addedBytes += bytes;
        } else if (
            bytes > maxUpdateElementBytes &&
            (!known || bytes > getSerializedBytes(withBookkeepingOf(known, change)))
        ) {
            oversized.add(change);
        }
    }
    if (addedBytes > maxUpdateElementBytes) {
        for (const change of added) {
            oversized.add(change);
        }
    }
    return oversized;
};

type ElementVersion = Pick<ExcalidrawElement, 'version' | 'versionNonce'>;

const isRemoteNewer = (remote: ElementVersion, local: ElementVersion) =>
    remote.version > local.version || (remote.version === local.version && remote.versionNonce < local.versionNonce);

const getExtent = (points: readonly FreeDrawPoint[], axis: 0 | 1) => {
    let min = Infinity;
    let max = -Infinity;
    for (const point of points) {
        min = Math.min(min, point[axis]);
        max = Math.max(max, point[axis]);
    }
    return max - min;
};

const appendStrokePoints = (
    element: ExcalidrawFreeDrawElement,
    newPoints: [number, number][],
    version: number
): ExcalidrawFreeDrawElement => {
    const points = [...element.points, ...(newPoints as FreeDrawPoint[])];
    const lastPressure = element.pressures.at(-1) ?? 0.5;
    return {
        ...element,
        points,
        pressures: element.simulatePressure
            ? element.pressures
            : [...element.pressures, ...newPoints.map(() => lastPressure)],
        width: getExtent(points, 0),
        height: getExtent(points, 1),
        version: Math.max(element.version, version),
        // Excalidraw's undo history sees a changed element only through a new versionNonce.
        versionNonce: randomIntFromInterval(0, 2 ** 31 - 1),
    };
};

export const createWhiteboardSync = (options: WhiteboardSyncOptions): WhiteboardSync => {
    const { transport } = options;
    const scene = new Map<string, ExcalidrawElement>();
    const sentVersions = new Map<string, number>();
    const previewIds = new Set<string>();
    const collaborators = new Map<SocketId, Collaborator>();
    const collaboratorTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
    const fingerprintMismatches = new Map<string, number>();
    const syncRequestTimes = new Map<string, number>();
    const answerWindows = new Map<string, { pendingVersions?: [string, number, number][] }>();
    let editor: ExcalidrawImperativeAPI | null = null;
    let activeStroke: { id: string; sentPointCount: number } | null = null;
    let pendingPointer: { x: number; y: number; tool: 'pointer' | 'laser'; button: 'up' | 'down' } | null = null;
    let pendingSyncRequest:
        | { holder: string; askedWithEmptyBoard: boolean; askNext: () => void; timeout: ReturnType<typeof setTimeout> }
        | undefined;
    let isConnectionLost = false;
    let isReadOnly = false;
    const readOnlyListeners = new Set<() => void>();

    const getElements = () => [...scene.values()].sort(compareByIndex);

    const sendWithoutRetry = (event: WhiteboardEvent, channel: WhiteboardChannel, destinations: string[]) => {
        transport.send(event, channel, destinations).catch(() => undefined);
    };

    const sendLiveToHolders = (event: WhiteboardEvent) => {
        const holders = options.getRemoteHolders();
        // LiveKit sends to everyone when the destination list is empty.
        if (holders.length > 0) {
            sendWithoutRetry(event, 'unreliable', holders);
        }
    };

    const sendUpdate = (elements: ExcalidrawElement[]) => {
        for (const element of elements) {
            sentVersions.set(element.id, element.version);
        }
        const holders = options.getRemoteHolders();
        // LiveKit sends to everyone when the destination list is empty.
        if (holders.length === 0) {
            return;
        }
        for (const chunk of splitBySerializedSize(elements, maxUpdateElementBytes)) {
            transport.send({ kind: 'update', elements: chunk }, 'reliable', holders).catch(() => {
                for (const element of chunk) {
                    if (sentVersions.get(element.id) === element.version) {
                        sentVersions.delete(element.id);
                    }
                }
            });
        }
    };

    const isUnsent = (element: ExcalidrawElement) =>
        element.id !== activeStroke?.id && element.version > (sentVersions.get(element.id) ?? 0);

    const updateThrottle = createThrottle(throttleMilliseconds, () => {
        // Sorting only the unsent elements keeps their z-order without sorting the whole scene every interval.
        const unsent = [...scene.values()]
            .filter(isUnsent)
            .sort(compareByIndex)
            .map((element) => ({ ...element }));
        if (unsent.length > 0) {
            sendUpdate(unsent);
        }
    });

    const strokeThrottle = createThrottle(throttleMilliseconds, () => {
        const element = activeStroke && scene.get(activeStroke.id);
        if (!activeStroke || element?.type !== 'freedraw' || element.points.length <= activeStroke.sentPointCount) {
            return;
        }
        if (activeStroke.sentPointCount === 0) {
            if (element.points.length >= 2) {
                activeStroke.sentPointCount = element.points.length;
                sendUpdate([{ ...element }]);
            }
            return;
        }
        let fromIndex = activeStroke.sentPointCount;
        const newPoints = element.points.slice(fromIndex).map(([x, y]): [number, number] => [x, y]);
        for (const points of splitBySerializedSize(newPoints, maxStrokePointBytes)) {
            sendLiveToHolders({ kind: 'stroke', id: element.id, version: element.version, fromIndex, points });
            fromIndex += points.length;
        }
        activeStroke.sentPointCount = element.points.length;
    });

    const pointerThrottle = createThrottle(throttleMilliseconds, () => {
        if (pendingPointer) {
            sendLiveToHolders({ kind: 'cursor', ...pendingPointer });
            pendingPointer = null;
        }
    });

    const replaceEditorScene = (elements: readonly ExcalidrawElement[]) => {
        editor?.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER });
    };

    const pushSceneToEditor = (api: ExcalidrawImperativeAPI) => {
        replaceEditorScene(
            reconcileElements(
                api.getSceneElementsIncludingDeleted().filter((element) => !isBlockedElement(element)),
                getElements() as RemoteExcalidrawElement[],
                api.getAppState()
            )
        );
    };

    const pushCollaborators = () => {
        editor?.updateScene({ collaborators: new Map(collaborators) });
    };

    const applyRemoteElements = (receivedElements: readonly ExcalidrawElement[]) => {
        const newerElements = receivedElements.filter((remote) => {
            const local = scene.get(remote.id);
            return (
                !local || (previewIds.has(remote.id) && remote.version >= local.version) || isRemoteNewer(remote, local)
            );
        });
        const idsPastCap = findIdsPastCapByIndex(scene, newerElements);
        for (const id of idsPastCap) {
            scene.delete(id);
            sentVersions.delete(id);
            previewIds.delete(id);
        }
        const remoteElements = newerElements.filter(({ id }) => !idsPastCap.has(id));
        const remoteIds = new Set(remoteElements.map((element) => element.id));
        if (editor) {
            const reconciled = reconcileElements(
                editor
                    .getSceneElementsIncludingDeleted()
                    .filter(({ id }) => !idsPastCap.has(id) && !(previewIds.has(id) && remoteIds.has(id))),
                remoteElements as RemoteExcalidrawElement[],
                editor.getAppState()
            );
            replaceEditorScene(reconciled);
            for (const element of reconciled) {
                if (remoteIds.has(element.id)) {
                    scene.set(element.id, element);
                }
            }
        } else {
            for (const remote of remoteElements) {
                scene.set(remote.id, remote);
            }
        }
        for (const remote of remoteElements) {
            sentVersions.set(remote.id, remote.version);
            previewIds.delete(remote.id);
        }
    };

    const applyStroke = (id: string, version: number, fromIndex: number, points: [number, number][]) => {
        const element = scene.get(id);
        if (element?.type !== 'freedraw' || fromIndex > element.points.length) {
            return;
        }
        const newPoints = points.slice(element.points.length - fromIndex);
        if (newPoints.length === 0 || element.points.length + newPoints.length > maxPreviewPoints) {
            return;
        }
        const preview = appendStrokePoints(element, newPoints, version);
        scene.set(id, preview);
        sentVersions.set(id, preview.version);
        previewIds.add(id);
        if (editor) {
            replaceEditorScene(
                editor.getSceneElementsIncludingDeleted().map((current) => (current.id === id ? preview : current))
            );
        }
    };

    const showCollaboratorPointer = (
        identity: string,
        pointer: { x: number; y: number; tool: 'pointer' | 'laser' },
        button: 'up' | 'down'
    ) => {
        const { username, color } = options.getCollaboratorInfo(identity);
        const socketId = identity as SocketId;
        collaborators.set(socketId, { id: identity, socketId, username, color, pointer, button });
        clearTimeout(collaboratorTimeouts.get(identity));
        collaboratorTimeouts.set(
            identity,
            setTimeout(() => {
                collaborators.delete(socketId);
                collaboratorTimeouts.delete(identity);
                pushCollaborators();
            }, staleMilliseconds)
        );
        pushCollaborators();
    };

    const getSceneFingerprint = () => hashElementsVersion(getElements());

    const stopSyncRequest = () => {
        clearTimeout(pendingSyncRequest?.timeout);
        pendingSyncRequest = undefined;
    };

    const setReadOnly = (readOnly: boolean) => {
        isReadOnly = readOnly;
        readOnlyListeners.forEach((listener) => listener());
    };

    const finishSyncRequest = () => {
        stopSyncRequest();
        if (!isConnectionLost) {
            setReadOnly(false);
        }
    };

    const sendSyncRequest = (holder: string) => {
        syncRequestTimes.set(holder, Date.now());
        const versions = getElements().map(({ id, version, versionNonce }): [string, number, number] => [
            id,
            version,
            versionNonce,
        ]);
        sendWithoutRetry({ kind: 'syncRequest', versions }, 'reliable', [holder]);
    };

    const askHolder = (holders: string[], position: number, askedWithEmptyBoard: boolean) => {
        stopSyncRequest();
        const holder = holders[position];
        if (holder === undefined) {
            finishSyncRequest();
            return;
        }
        sendSyncRequest(holder);
        const askNext = () => askHolder(holders, position + 1, askedWithEmptyBoard);
        pendingSyncRequest = { holder, askedWithEmptyBoard, askNext, timeout: setTimeout(askNext, staleMilliseconds) };
    };

    const requestSync = () => askHolder([...options.getRemoteHolders()].sort(), 0, scene.size === 0);

    const handleSceneFingerprint = (sender: string, fingerprint: number) => {
        if (fingerprint === getSceneFingerprint()) {
            fingerprintMismatches.delete(sender);
            return;
        }
        const mismatches = (fingerprintMismatches.get(sender) ?? 0) + 1;
        if (mismatches < mismatchesBeforeSync) {
            fingerprintMismatches.set(sender, mismatches);
            return;
        }
        fingerprintMismatches.delete(sender);
        const isAwaitingAnswer = Date.now() - (syncRequestTimes.get(sender) ?? -Infinity) < staleMilliseconds;
        if (!isAwaitingAnswer) {
            sendSyncRequest(sender);
        }
    };

    const answerSyncRequest = (requester: string, versions: [string, number, number][]) => {
        const openWindow = answerWindows.get(requester);
        if (openWindow) {
            openWindow.pendingVersions = versions;
            return;
        }
        const requesterVersions = new Map(
            versions.map(([id, version, versionNonce]) => [id, { version, versionNonce }])
        );
        const missing = getElements().filter((element) => {
            const theirs = requesterVersions.get(element.id);
            return !theirs || isRemoteNewer(element, theirs);
        });
        const wanted = versions
            .filter(([id, version, versionNonce]) => {
                const mine = scene.get(id);
                return !mine || isRemoteNewer({ version, versionNonce }, mine);
            })
            .map(([id]) => id);
        const chunks = splitBySerializedSize(
            missing,
            maxSnapshotElementBytes - getSerializedBytes(wanted),
            WHITEBOARD_LIMITS.maxElements
        );
        const atLeastOneChunk = chunks.length > 0 ? chunks : [[]];
        const events = atLeastOneChunk.map((elements, position): WhiteboardEvent => ({
            kind: 'snapshot',
            elements,
            wanted: position === 0 ? wanted : [],
        }));
        answerWindows.set(requester, {});
        void Promise.all([
            Promise.allSettled(events.map((event) => transport.send(event, 'stream', [requester]))),
            wait(staleMilliseconds),
        ]).then(() => {
            const pendingVersions = answerWindows.get(requester)?.pendingVersions;
            answerWindows.delete(requester);
            if (pendingVersions) {
                answerSyncRequest(requester, pendingVersions);
            }
        });
    };

    const pushWantedElements = (holder: string, wanted: readonly string[]) => {
        const elements = [...new Set(wanted)].flatMap((id) => {
            const element = scene.get(id);
            return element ? [{ ...element }] : [];
        });
        for (const chunk of splitBySerializedSize(elements, maxUpdateElementBytes)) {
            sendWithoutRetry({ kind: 'update', elements: chunk }, 'reliable', [holder]);
        }
    };

    const handlePayload = (payload: string, sender: string) => {
        const event = parseWhiteboardEvent(payload);
        if (!event) {
            return;
        }
        switch (event.kind) {
            case 'update':
                applyRemoteElements(event.elements);
                return;
            case 'snapshot':
                // An empty answer proves the boards matched only when the chain started with shapes and the holder wants none of them.
                if (
                    sender === pendingSyncRequest?.holder &&
                    event.elements.length === 0 &&
                    (pendingSyncRequest.askedWithEmptyBoard || event.wanted.length > 0)
                ) {
                    pendingSyncRequest.askNext();
                } else if (event.elements.length > 0 || sender === pendingSyncRequest?.holder) {
                    finishSyncRequest();
                }
                syncRequestTimes.delete(sender);
                applyRemoteElements(event.elements);
                pushWantedElements(sender, event.wanted);
                return;
            case 'stroke':
                applyStroke(event.id, event.version, event.fromIndex, event.points);
                return;
            case 'cursor':
                showCollaboratorPointer(sender, { x: event.x, y: event.y, tool: event.tool }, event.button);
                return;
            case 'sceneFingerprint':
                handleSceneFingerprint(sender, event.fingerprint);
                return;
            case 'syncRequest':
                answerSyncRequest(sender, event.versions);
                return;
            default: {
                const unhandled: never = event;
                return unhandled;
            }
        }
    };

    const unsubscribe = transport.onReceive(handlePayload);
    const sceneFingerprintInterval = setInterval(() => {
        sendLiveToHolders({ kind: 'sceneFingerprint', fingerprint: getSceneFingerprint() });
    }, staleMilliseconds);

    const isMissingSceneElements = (ids: ReadonlySet<string>) => {
        // Fewer ids than scene elements proves one is missing; otherwise blocked editor elements may pad the count.
        if (ids.size < scene.size) {
            return true;
        }
        for (const id of scene.keys()) {
            if (!ids.has(id)) {
                return true;
            }
        }
        return false;
    };

    const handleEditorChange = (elements: readonly ExcalidrawElement[], appState: AppState) => {
        const editorIds = new Set<string>();
        const changes: ExcalidrawElement[] = [];
        let editorIsBehind = false;
        let editorHoldsBlockedElements = false;
        for (const element of elements) {
            editorIds.add(element.id);
            editorHoldsBlockedElements ||= isBlockedElement(element);
            const known = scene.get(element.id);
            if (known && known !== element && known.version > element.version) {
                editorIsBehind = true;
            } else if (isReceivableElement(element)) {
                changes.push(element);
            }
        }
        const admissible = isReadOnly ? changes.filter((change) => change === scene.get(change.id)) : changes;
        const oversized = findOversizedChanges(scene, admissible);
        const fitting = admissible.filter((change) => !oversized.has(change));
        const admitted = admitLocalChanges(scene, fitting);
        for (const element of admitted) {
            scene.set(element.id, element);
        }
        const admittedChanges = new Set(admitted);
        const refusedIds = new Set(changes.filter((change) => !admittedChanges.has(change)).map(({ id }) => id));
        const drawingId = appState.newElement?.type === 'freedraw' ? appState.newElement.id : null;
        if (activeStroke && activeStroke.id !== drawingId) {
            activeStroke = null;
        }
        if (drawingId && !activeStroke) {
            activeStroke = { id: drawingId, sentPointCount: 0 };
        }
        if (activeStroke) {
            strokeThrottle.schedule();
        }
        if (admitted.some(isUnsent)) {
            updateThrottle.schedule();
        }
        if (refusedIds.size > 0) {
            replaceEditorScene(
                elements.flatMap((element) => (refusedIds.has(element.id) ? (scene.get(element.id) ?? []) : [element]))
            );
        }
        if (oversized.size > 0) {
            options.onContentTooLarge();
        }
        if (admitted.length < fitting.length) {
            options.onBoardFull();
        }
        if (editor && (editorIsBehind || editorHoldsBlockedElements || isMissingSceneElements(editorIds))) {
            pushSceneToEditor(editor);
        }
    };

    const keepInScene = (element: ExcalidrawElement | undefined) => {
        if (element && scene.has(element.id)) {
            scene.set(element.id, element);
            updateThrottle.schedule();
        }
    };

    const endInteractionInProgress = (api: ExcalidrawImperativeAPI) => {
        const { newElement, multiElement, editingTextElement } = api.getAppState();
        if (editingTextElement) {
            // Excalidraw has no API to close its text editor; it commits the text on Escape.
            document
                .querySelector('.excalidraw-wysiwyg')
                ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
            keepInScene(api.getSceneElementsIncludingDeleted().find(({ id }) => id === editingTextElement.id));
            return;
        }
        const drawing = newElement ?? multiElement;
        if (!drawing) {
            return;
        }
        const elements = api
            .getSceneElementsIncludingDeleted()
            .map((element) => (element.id === drawing.id ? newElementWith(element, { isDeleted: true }) : element));
        api.updateScene({
            elements,
            appState: { newElement: null, multiElement: null },
            captureUpdate: CaptureUpdateAction.NEVER,
        });
        keepInScene(elements.find(({ id }) => id === drawing.id));
    };

    const setConnectionLost = (isLost: boolean) => {
        if (isLost === isConnectionLost) {
            return;
        }
        isConnectionLost = isLost;
        if (!isLost) {
            requestSync();
            return;
        }
        if (editor) {
            endInteractionInProgress(editor);
            if (!isReadOnly) {
                options.onEditingPaused();
            }
        }
        setReadOnly(true);
    };

    return {
        getElements,
        attachEditor: (api) => {
            editor = api;
        },
        detachEditor: () => {
            editor = null;
        },
        handleEditorChange,
        handlePointerUpdate: ({ pointer, button }) => {
            pendingPointer = { x: pointer.x, y: pointer.y, tool: pointer.tool, button };
            pointerThrottle.schedule();
        },
        requestSync,
        setConnectionLost,
        isReadOnly: () => isReadOnly,
        subscribeReadOnly: (listener) => {
            readOnlyListeners.add(listener);
            return () => {
                readOnlyListeners.delete(listener);
            };
        },
        getDebugState: () => ({
            elements: getElements().map((element) => ({
                id: element.id,
                type: element.type,
                version: element.version,
                isDeleted: element.isDeleted,
                ...(element.type === 'freedraw' && { pointCount: element.points.length }),
            })),
            sceneFingerprint: getSceneFingerprint(),
            collaboratorIdentities: [...collaborators.keys()],
        }),
        dispose: () => {
            unsubscribe();
            clearInterval(sceneFingerprintInterval);
            stopSyncRequest();
            answerWindows.clear();
            updateThrottle.cancel();
            strokeThrottle.cancel();
            pointerThrottle.cancel();
            for (const timeout of collaboratorTimeouts.values()) {
                clearTimeout(timeout);
            }
            editor = null;
        },
    };
};
