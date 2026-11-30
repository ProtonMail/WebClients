import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { AppState, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';

export type WhiteboardEvent =
    | { kind: 'update'; boardId: string; elements: ExcalidrawElement[] }
    | {
          kind: 'stroke';
          boardId: string;
          id: string;
          version: number;
          fromIndex: number;
          points: [number, number][];
      }
    | { kind: 'cursor'; boardId: string; x: number; y: number; tool: 'pointer' | 'laser'; button: 'up' | 'down' }
    | { kind: 'sceneFingerprint'; boardId: string; fingerprint: number }
    | { kind: 'syncRequest'; boardId: string }
    | { kind: 'snapshot'; boardId: string; elements: ExcalidrawElement[] };

/** `stream` is a LiveKit byte stream: no 15 KB packet limit, and the only channel for addressed snapshots. */
export type WhiteboardChannel = 'reliable' | 'unreliable' | 'stream';

export interface WhiteboardTransport {
    send(event: WhiteboardEvent, channel: WhiteboardChannel, destinations?: string[]): Promise<void>;
    /** `payload` is the decrypted JSON of one event, from a sender whose LiveKit identity matched its MLS sender. */
    onReceive(handler: (payload: string, senderIdentity: string) => void): () => void;
}

export interface WhiteboardCollaboratorInfo {
    username: string;
    color: { background: string; stroke: string };
}

export interface WhiteboardSyncOptions {
    boardId: string;
    transport: WhiteboardTransport;
    /** Remote participants whose `whiteboard` attribute is this board, in any order. */
    getRemoteHolders: () => string[];
    getCollaboratorInfo: (identity: string) => WhiteboardCollaboratorInfo;
    /** Elements carried over from a board this participant left for this one, sent to the other holders. */
    initialElements?: readonly ExcalidrawElement[];
    /** Called when the editor holds new shapes the live element cap kept out of the scene. */
    onBoardFull: () => void;
}

export interface WhiteboardDebugState {
    boardId: string;
    elements: { id: string; type: string; version: number; isDeleted: boolean; pointCount?: number }[];
    sceneFingerprint: number;
    collaboratorIdentities: string[];
}

/** Lives for as long as the local participant holds the board, with or without the editor mounted. */
export interface WhiteboardSync {
    readonly boardId: string;
    getElements(): readonly ExcalidrawElement[];
    attachEditor(api: ExcalidrawImperativeAPI): void;
    detachEditor(): void;
    handleEditorChange(elements: readonly ExcalidrawElement[], appState: AppState): void;
    handlePointerUpdate(payload: {
        pointer: { x: number; y: number; tool: 'pointer' | 'laser' };
        button: 'up' | 'down';
    }): void;
    /** Asks the remote holders for a snapshot, lowest identity first, the next one when none arrives in time. */
    requestSync(): void;
    getDebugState(): WhiteboardDebugState;
    dispose(): void;
}

export const WHITEBOARD_LIMITS = {
    /** Live elements in a scene. Deleted ones stay as tombstones and count only toward `maxElementsPerEvent`. */
    maxElements: 5_000,
    maxElementsPerEvent: 20_000,
    maxSnapshotBytes: 5 * 1024 * 1024,
    maxEventBytes: 1024 * 1024,
    /** Above this a reliable event goes out as a byte stream instead of one data packet. */
    maxPacketBytes: 14_000,
} as const;
