import { readReadingAnchor, restoreReadingPosition } from './virtualMessageChainAnchor';

const messages = [{ id: 'first' }, { id: 'second' }, { id: 'third' }];

function appendRow(column: HTMLElement, index: number, top: number, height: number) {
    const row = document.createElement('div');
    row.dataset.index = String(index);
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 720, height));
    column.append(row);
}

describe('readReadingAnchor', () => {
    it('skips a row ending at the viewport edge and records the first partly visible row', () => {
        const column = document.createElement('div');
        appendRow(column, 0, 10, 80);
        appendRow(column, 1, 90, 50);
        appendRow(column, 2, 140, 50);

        expect(readReadingAnchor(column, messages, 90)).toEqual({ kind: 'reading', id: 'second', top: 0 });
        expect(readReadingAnchor(column, messages, 100)).toEqual({ kind: 'reading', id: 'second', top: -10 });
    });

    it('records a positive offset if the first mounted row starts below the viewport edge', () => {
        const column = document.createElement('div');
        appendRow(column, 2, 125, 30);

        expect(readReadingAnchor(column, messages, 100)).toEqual({ kind: 'reading', id: 'third', top: 25 });
    });

    it('does not invent an anchor when no row intersects the viewport', () => {
        const column = document.createElement('div');
        appendRow(column, 0, 10, 20);

        expect(readReadingAnchor(column, messages, 100)).toBeUndefined();
    });

    it('ignores a row whose index does not point to a current message', () => {
        const column = document.createElement('div');
        appendRow(column, 4, 110, 40);

        expect(readReadingAnchor(column, messages, 100)).toBeUndefined();
    });
});

describe('restoreReadingPosition', () => {
    function createTranscript(scrollTop = 300) {
        const scroll = document.createElement('div');
        const column = document.createElement('div');
        Object.defineProperties(scroll, {
            clientHeight: { value: 100 },
            scrollHeight: { value: 500 },
        });
        scroll.scrollTop = scrollTop;
        vi.spyOn(scroll, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 720, 100));
        // The anchor moved to a new index after a branch change.
        const indexes = new Map([['second', 2]]);
        const virtualizer = {
            scrollToOffset: vi.fn(),
            scrollToEnd: vi.fn(),
            getOffsetForIndex: vi.fn((): [number, 'start'] | undefined => [240, 'start']),
        };
        return { scroll, column, indexes, virtualizer };
    }

    it('follows the end when appended content extends the transcript', () => {
        const transcript = createTranscript();
        restoreReadingPosition({ ...transcript, position: { kind: 'following' } });

        expect(transcript.virtualizer.scrollToEnd).toHaveBeenCalledExactlyOnceWith({ behavior: 'instant' });
        expect(transcript.virtualizer.scrollToOffset).not.toHaveBeenCalled();
    });

    it('leaves a following transcript already within two pixels of the end alone', () => {
        const transcript = createTranscript(398);
        restoreReadingPosition({ ...transcript, position: { kind: 'following' } });

        expect(transcript.virtualizer.scrollToEnd).not.toHaveBeenCalled();
    });

    it.each([
        { top: 95, height: 50, savedTop: -20, target: 315, description: 'restores a partly visible row' },
        { top: 80, height: 12, savedTop: -20, target: 291, description: 'keeps a pixel of a shrunken row visible' },
        { top: 110, height: 50, savedTop: 25, target: 285, description: 'restores a row below the viewport edge' },
    ])('$description at its new index', ({ top, height, savedTop, target }) => {
        const transcript = createTranscript();
        appendRow(transcript.column, 2, top, height);

        restoreReadingPosition({ ...transcript, position: { kind: 'reading', id: 'second', top: savedTop } });

        expect(transcript.virtualizer.scrollToOffset).toHaveBeenCalledExactlyOnceWith(target, { behavior: 'instant' });
        expect(transcript.virtualizer.getOffsetForIndex).not.toHaveBeenCalled();
    });

    it('leaves the scroll offset alone if the measured row is within one pixel of the anchor', () => {
        const transcript = createTranscript();
        appendRow(transcript.column, 2, 83, 50);

        restoreReadingPosition({ ...transcript, position: { kind: 'reading', id: 'second', top: -18 } });

        expect(transcript.virtualizer.scrollToOffset).not.toHaveBeenCalled();
    });

    it('uses the virtual offset when the anchor row is unmounted', () => {
        const transcript = createTranscript();
        restoreReadingPosition({ ...transcript, position: { kind: 'reading', id: 'second', top: -20 } });

        expect(transcript.virtualizer.getOffsetForIndex).toHaveBeenCalledExactlyOnceWith(2, 'start');
        expect(transcript.virtualizer.scrollToOffset).toHaveBeenCalledExactlyOnceWith(260, { behavior: 'instant' });
    });

    it('does not scroll to a stale index if the anchor message is missing', () => {
        const transcript = createTranscript();
        restoreReadingPosition({ ...transcript, position: { kind: 'reading', id: 'removed', top: -20 } });

        expect(transcript.virtualizer.getOffsetForIndex).not.toHaveBeenCalled();
        expect(transcript.virtualizer.scrollToOffset).not.toHaveBeenCalled();
    });

    it('does not scroll when the unmounted row has no virtual offset yet', () => {
        const transcript = createTranscript();
        transcript.virtualizer.getOffsetForIndex.mockReturnValue(undefined);

        restoreReadingPosition({ ...transcript, position: { kind: 'reading', id: 'second', top: -20 } });

        expect(transcript.virtualizer.scrollToOffset).not.toHaveBeenCalled();
    });
});
