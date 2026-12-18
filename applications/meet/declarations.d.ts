declare module '*.worker.ts' {
    class WebpackWorker extends Worker {
        constructor();
    }
    export default WebpackWorker;
}

declare module '*.gif' {
    const src: string;
    export default src;
}

interface DocumentPictureInPictureEvent extends Event {
    readonly window: Window;
}

interface DocumentPictureInPicture extends EventTarget {
    readonly window: Window | null;
    requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
    addEventListener(type: 'enter', listener: (event: DocumentPictureInPictureEvent) => void): void;
    removeEventListener(type: 'enter', listener: (event: DocumentPictureInPictureEvent) => void): void;
}

interface Window {
    documentPictureInPicture?: DocumentPictureInPicture;
}
