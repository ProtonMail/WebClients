import { useSyncExternalStore } from 'react';

import type { WhiteboardSync } from '@proton/meet/whiteboard/types';

declare global {
    interface Window {
        EXCALIDRAW_ASSET_PATH?: string;
    }
}

const requestWhiteboardModule = () => {
    window.EXCALIDRAW_ASSET_PATH = '/assets/excalidraw/';
    return import('@proton/meet/whiteboard/whiteboardModule');
};

let whiteboardModuleRequest: ReturnType<typeof requestWhiteboardModule> | null = null;

export const loadWhiteboardModule = () => {
    if (!whiteboardModuleRequest) {
        whiteboardModuleRequest = requestWhiteboardModule();
        whiteboardModuleRequest.catch(() => {
            whiteboardModuleRequest = null;
        });
    }
    return whiteboardModuleRequest;
};

type WhiteboardModule = Awaited<ReturnType<typeof loadWhiteboardModule>>;

export interface WhiteboardSession {
    sync: WhiteboardSync;
    WhiteboardEditor: WhiteboardModule['WhiteboardEditor'];
    dispose: () => void;
}

let currentSession: WhiteboardSession | null = null;
const listeners = new Set<() => void>();

const notifyListeners = () => listeners.forEach((listener) => listener());

export const setWhiteboardSession = (session: WhiteboardSession) => {
    currentSession = session;
    notifyListeners();
};

export const endWhiteboardSession = () => {
    const session = currentSession;
    if (!session) {
        return;
    }
    currentSession = null;
    session.dispose();
    notifyListeners();
};

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

export const getWhiteboardSession = () => currentSession;

export const useWhiteboardSession = () => useSyncExternalStore(subscribe, getWhiteboardSession);
