import { useEffect, useRef, useState } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { IconDocumentUpload } from './icons';

import './FileDrop.scss';

export interface DroppedFile {
    /** The files the first time, nothing after: a mode opened again later doesn't translate them again. */
    take: () => File[] | undefined;
}

export const createDroppedFile = (files: File[]): DroppedFile => {
    let taken = false;
    return {
        take: () => {
            if (taken) {
                return undefined;
            }
            taken = true;
            return files;
        },
    };
};

export const useDroppedFile = (dropped: DroppedFile | undefined, onFiles: (files: File[]) => void) => {
    const onFilesRef = useRef(onFiles);
    onFilesRef.current = onFiles;
    useEffect(() => {
        const files = dropped?.take();
        if (files?.length) {
            onFilesRef.current(files);
        }
    }, [dropped]);
};

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

/** A dialog of Proton's, such as the Drive file picker, may take files itself: what is dropped there is its own. */
const isInModal = (target: EventTarget | null) => target instanceof Element && target.closest('.modal-two') !== null;

interface FrameDropHandlers {
    onDrag: () => void;
    onDrop: (files: File[]) => void;
}

/** Set while `FileDrop` is mounted: what a frame of the app's own says over its private port comes here. */
let frameDropHandlers: FrameDropHandlers | undefined;

/** A file is dragged over a frame of the app's own, such as the pages of a Word file, whose port said so. */
export const reportFrameDrag = () => frameDropHandlers?.onDrag();

/** Files were dropped on a frame of the app's own before the layer came over it. Anything else is ignored. */
export const reportFrameDrop = (files: unknown) => {
    if (Array.isArray(files) && files.length && files.every((file: unknown) => file instanceof File)) {
        frameDropHandlers?.onDrop(files);
    }
};

interface Props {
    onFiles: (files: File[]) => void;
}

/**
 * Drags over a frame, such as the pages of a Word file, go to the frame and not to the window: the frame says when
 * one starts, and the layer then lies over it, so that the rest of the drag and the drop come to the window. Only
 * while it is shown: otherwise it lets the pointer through, and never stands in the way.
 */
export const FileDrop = ({ onFiles }: Props) => {
    const [isDragging, setIsDragging] = useState(false);
    const [isOverModal, setIsOverModal] = useState(false);
    const onFilesRef = useRef(onFiles);
    onFilesRef.current = onFiles;
    // Entering an element inside the window comes before leaving the one around it: counted, the two tell when the
    // file has left the window.
    const enteredRef = useRef(0);

    useEffect(() => {
        const stop = () => {
            enteredRef.current = 0;
            setIsDragging(false);
        };
        const handleEnter = (event: DragEvent) => {
            if (hasFiles(event)) {
                enteredRef.current += 1;
                setIsDragging(true);
            }
        };
        const handleLeave = (event: DragEvent) => {
            if (hasFiles(event)) {
                enteredRef.current = Math.max(0, enteredRef.current - 1);
                setIsDragging(enteredRef.current > 0);
            }
        };
        const handleOver = (event: DragEvent) => {
            if (!hasFiles(event)) {
                return;
            }
            const overModal = isInModal(event.target);
            setIsOverModal(overModal);
            // Without this the browser opens the file in place of the app.
            if (!overModal) {
                event.preventDefault();
            }
        };
        // A file dragged over a frame, or dropped on it before the layer came over it: only frames that hold a port
        // of the app's say so, never a window message, which any frame in the page can send.
        const handlers: FrameDropHandlers = {
            onDrag: () => {
                setIsOverModal(false);
                setIsDragging(true);
            },
            onDrop: (files) => {
                stop();
                onFilesRef.current(files);
            },
        };
        frameDropHandlers = handlers;
        const handleDrop = (event: DragEvent) => {
            if (!hasFiles(event)) {
                return;
            }
            stop();
            if (isInModal(event.target)) {
                return;
            }
            event.preventDefault();
            const files = Array.from(event.dataTransfer?.files ?? []);
            if (files.length) {
                onFilesRef.current(files);
            }
        };
        window.addEventListener('dragenter', handleEnter);
        window.addEventListener('dragleave', handleLeave);
        window.addEventListener('dragover', handleOver);
        window.addEventListener('drop', handleDrop);
        // A drag that ends without a drop or a way out of the window, such as one cancelled with Escape.
        window.addEventListener('dragend', stop);
        return () => {
            if (frameDropHandlers === handlers) {
                frameDropHandlers = undefined;
            }
            window.removeEventListener('dragenter', handleEnter);
            window.removeEventListener('dragleave', handleLeave);
            window.removeEventListener('dragover', handleOver);
            window.removeEventListener('drop', handleDrop);
            window.removeEventListener('dragend', stop);
        };
    }, []);

    // A drag that ended without the window knowing, such as one that left it through a frame, must not leave the
    // layer shown: the pointer moves only once no drag is going on.
    useEffect(() => {
        if (!isDragging) {
            return;
        }
        const handlePointer = () => {
            if (enteredRef.current === 0) {
                setIsDragging(false);
            }
        };
        window.addEventListener('pointermove', handlePointer);
        window.addEventListener('pointerdown', handlePointer);
        return () => {
            window.removeEventListener('pointermove', handlePointer);
            window.removeEventListener('pointerdown', handlePointer);
        };
    }, [isDragging]);

    return (
        <div
            className={clsx(
                'translate-file-drop fixed inset-0 flex items-center justify-center',
                isDragging && !isOverModal && 'translate-file-drop--shown'
            )}
            aria-hidden="true"
        >
            <div className="translate-file-drop__frame absolute" />
            <p className="relative m-0 flex flex-column flex-nowrap items-center gap-4 lumo-title-large lumo-color-glyph">
                <span className="translate-file-drop__tile flex items-center justify-center">
                    <IconDocumentUpload size={6} />
                </span>
                {c('Info').t`Drop to translate`}
            </p>
        </div>
    );
};
