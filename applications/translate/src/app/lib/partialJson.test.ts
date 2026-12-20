import { getFinishedItems, getWrittenText } from './partialJson';

describe('getFinishedItems', () => {
    const answer = JSON.stringify({
        language: 'de',
        blocks: [
            { lines: [0, 1], text: 'a "}" \\ b' },
            { lines: [2], text: 'c' },
        ],
    });

    it('returns only the items that have arrived completely', () => {
        const second = answer.indexOf('{"lines":[2]');
        expect(getFinishedItems(answer.slice(0, second - 2), 'blocks')).toEqual([]);
        expect(getFinishedItems(answer.slice(0, second + 5), 'blocks')).toEqual([
            { lines: [0, 1], text: 'a "}" \\ b' },
        ]);
        expect(getFinishedItems(answer, 'blocks')).toHaveLength(2);
    });

    it('never throws, wherever the answer is cut', () => {
        for (let end = 0; end <= answer.length; end++) {
            expect(getFinishedItems(answer.slice(0, end), 'blocks').length).toBeLessThanOrEqual(2);
        }
    });

    it('stops at the end of the list and ignores answers without it', () => {
        expect(getFinishedItems('{"blocks":[{"a":1}],"other":[{"b":2}]}', 'blocks')).toEqual([{ a: 1 }]);
        expect(getFinishedItems('I cannot help with that.', 'blocks')).toEqual([]);
    });
});

describe('getWrittenText', () => {
    it('tells which text is being written, and how much of it is there', () => {
        const answer =
            '{"language":"fr","texts":[{"id":"0","translation":"Bonjour"},{"id":"3","translation":"Le \\"train\\" de n';
        expect(getWrittenText(answer, 'texts')).toEqual({ id: '3', written: 15 });
        expect(
            getWrittenText('{"language":"fr","texts":[{"id":"0","translation":"Bonjour"},{"i', 'texts')
        ).toBeUndefined();
        expect(
            getWrittenText('{"language":"fr","texts":[{"id":"0","translation":"Bonjour"}]}', 'texts')
        ).toBeUndefined();
        expect(getWrittenText('{"language":"fr","texts":[{"id":"7","tra', 'texts')).toEqual({ id: '7', written: 0 });
    });
});
