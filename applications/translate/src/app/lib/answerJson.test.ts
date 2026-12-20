import { parseAnswerArray, parseAnswerObject } from './answerJson';

describe('parseAnswerObject', () => {
    it('reads an object wrapped in a code fence and text', () => {
        expect(parseAnswerObject('Here:\n```json\n{"a": "b"}\n```\nDone.')).toEqual({ a: 'b' });
    });

    it('removes invisible characters from the values', () => {
        expect(parseAnswerObject('{"a": "b​c"}')).toEqual({ a: 'bc' });
    });

    it('returns undefined when there is no object or it does not parse', () => {
        expect(parseAnswerObject('no json')).toBeUndefined();
        expect(parseAnswerObject('{"a": ')).toBeUndefined();
        expect(parseAnswerObject('} {')).toBeUndefined();
    });
});

describe('parseAnswerArray', () => {
    it('reads an array wrapped in text', () => {
        expect(parseAnswerArray('Sure: ["a", "b"]')).toEqual(['a', 'b']);
    });

    it('returns undefined when there is no array or it does not parse', () => {
        expect(parseAnswerArray('{"a": 1}')).toBeUndefined();
        expect(parseAnswerArray('["a",')).toBeUndefined();
    });
});
