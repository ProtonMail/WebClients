import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { AppState, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';

export type WhiteboardEvent =
    | { kind: 'update'; elements: ExcalidrawElement[] }
    | {
          kind: 'stroke';
          id: string;
          version: number;
          fromIndex: number;
          points: [number, number][];
      }
    | { kind: 'cursor'; x: number; y: number; tool: 'pointer' | 'laser'; button: 'up' | 'down' }
    | { kind: 'sceneFingerprint'; fingerprint: number }
    | { kind: 'syncRequest' }
    | { kind: 'snapshot'; elements: ExcalidrawElement[] };

/** `stream` is a LiveKit byte stream: no 15 KB packet limit, and the only channel for addressed snapshots. */
export type WhiteboardChannel = 'reliable' | 'unreliable' | 'stream';

export interface WhiteboardTransport {
    send(event: WhiteboardEvent, channel: WhiteboardChannel, destinations?: string[]): Promise<void>;
    /**
     * `payload` is the decrypted JSON of one event. `senderIdentity` is the LiveKit identity the encryption was bound
     * to, not an MLS-verified sender: any meeting member holds the key.
     */
    onReceive(handler: (payload: string, senderIdentity: string) => void): () => void;
}

export interface WhiteboardCollaboratorInfo {
    username: string;
    color: { background: string; stroke: string };
}

export interface WhiteboardSyncOptions {
    transport: WhiteboardTransport;
    /** Remote participants who hold the board (a non-empty `whiteboard` attribute), in any order. */
    getRemoteHolders: () => string[];
    getCollaboratorInfo: (identity: string) => WhiteboardCollaboratorInfo;
    /** Called when the editor holds new shapes the live element cap kept out of the scene. */
    onBoardFull: () => void;
    /** Called when the editor holds content too large to send, kept out of the scene. */
    onContentTooLarge: () => void;
}

export interface WhiteboardDebugState {
    elements: { id: string; type: string; version: number; isDeleted: boolean; pointCount?: number }[];
    sceneFingerprint: number;
    collaboratorIdentities: string[];
}

/** Lives for as long as the local participant holds the board, with or without the editor mounted. */
export interface WhiteboardSync {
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
