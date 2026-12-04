import { newElementWith, restoreElements } from '@excalidraw/excalidraw';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';

/**
 * Excalidraw measures a text once, when it is committed, and only repaints it when a font loads. A text committed
 * before its font loaded keeps the fallback font's size and shows cut off on every board. Only growing keeps peers
 * whose engines measure the same font a fraction of a pixel apart from rewriting each other's texts. A label is left
 * alone: growing it means growing its container, which only Excalidraw's unexported text editing path does.
 */
export const growTextToLoadedFonts = (
    elements: readonly ExcalidrawElement[],
    editingTextId: string | undefined
): ExcalidrawElement[] | null => {
    const measured = new Map(
        restoreElements(elements, null, { refreshDimensions: true, repairBindings: true }).map((element) => [
            element.id,
            element,
        ])
    );
    let didGrow = false;
    const grown = elements.map((element) => {
        const remeasured = measured.get(element.id);
        if (
            element.type !== 'text' ||
            element.containerId ||
            element.id === editingTextId ||
            remeasured?.type !== 'text' ||
            (remeasured.width <= element.width && remeasured.height <= element.height)
        ) {
            return element;
        }
        didGrow = true;
        const { text, x, y, width, height } = remeasured;
        return newElementWith(element, { text, x, y, width, height });
    });
    return didGrow ? grown : null;
};
