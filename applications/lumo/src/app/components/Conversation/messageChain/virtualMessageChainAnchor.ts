import type { Virtualizer } from '@tanstack/react-virtual';

import type { Message, MessageId } from '../../../types';

export type ReadingAnchor = { kind: 'reading'; id: MessageId; top: number };
export type ReadingPosition = { kind: 'following' } | ReadingAnchor;

type RestoreOptions = {
    position: ReadingPosition;
    scroll: HTMLDivElement;
    column: HTMLDivElement;
    indexes: ReadonlyMap<MessageId, number>;
    virtualizer: Pick<Virtualizer<HTMLDivElement, Element>, 'scrollToEnd' | 'scrollToOffset' | 'getOffsetForIndex'>;
};

/** Remember the first row that extends below the viewport's top so later height changes don't move the reader. */
export function readReadingAnchor(
    column: HTMLDivElement,
    messages: readonly Pick<Message, 'id'>[],
    viewportTop: number
): ReadingAnchor | undefined {
    for (const row of column.querySelectorAll<HTMLElement>(':scope > [data-index]')) {
        const bounds = row.getBoundingClientRect();
        if (bounds.bottom > viewportTop) {
            const message = messages[Number(row.dataset.index)];
            return message && { kind: 'reading', id: message.id, top: bounds.top - viewportTop };
        }
    }
}

/** Keep a resized anchor at its saved offset, or leave one pixel visible if the row has shrunk past that offset. */
function getAnchorCorrection(viewportTop: number, row: Pick<DOMRect, 'top' | 'height'>, savedOffset: number) {
    const offset = Math.max(savedOffset, 1 - row.height);
    return row.top - viewportTop - offset;
}

/** Restore the saved message by ID. Its current index may have changed since the reader started scrolling. */
export function restoreReadingPosition({ position, scroll, column, indexes, virtualizer }: RestoreOptions) {
    if (position.kind === 'following') {
        if (scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop > 2) {
            virtualizer.scrollToEnd({ behavior: 'instant' });
        }
        return;
    }

    const index = indexes.get(position.id);
    if (index === undefined) return;

    const row = column.querySelector<HTMLElement>(`[data-index="${index}"]`);
    if (!row) {
        // Use the virtual offset until the anchor row's DOM is available again.
        const offset = virtualizer.getOffsetForIndex(index, 'start');
        if (offset) virtualizer.scrollToOffset(offset[0] - position.top, { behavior: 'instant' });
        return;
    }

    const delta = getAnchorCorrection(scroll.getBoundingClientRect().top, row.getBoundingClientRect(), position.top);
    if (Math.abs(delta) > 1) {
        virtualizer.scrollToOffset(scroll.scrollTop + delta, { behavior: 'instant' });
    }
}
