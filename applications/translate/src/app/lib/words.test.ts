import { extendWords, splitWords } from './words';

describe('splitWords', () => {
    it('cuts a text into words and what is between them, without losing a character', () => {
        const text = "Bonjour, comment vas-tu aujourd'hui ?";
        const tokens = splitWords(text, 'fr');

        expect(tokens.map((token) => token.text).join('')).toBe(text);
        expect(tokens.filter((token) => token.isWord).map((token) => token.text)).toEqual([
            'Bonjour',
            'comment',
            'vas',
            'tu',
            "aujourd'hui",
        ]);
        expect(tokens.every((token) => text.startsWith(token.text, token.start))).toBe(true);
    });

    it('keeps line breaks and punctuation between words as one token', () => {
        expect(splitWords('One.\n\nTwo', 'en')).toEqual([
            { text: 'One', start: 0, isWord: true },
            { text: '.\n\n', start: 3, isWord: false },
            { text: 'Two', start: 6, isWord: true },
        ]);
    });

    it('still finds words for a language code the browser does not know', () => {
        expect(
            splitWords('Grüezi mitenand', 'not a locale')
                .filter((token) => token.isWord)
                .map((token) => token.text)
        ).toEqual(['Grüezi', 'mitenand']);
    });

    it('returns nothing for an empty text', () => {
        expect(splitWords('', 'en')).toEqual([]);
    });
});

describe('extendWords', () => {
    it.each([
        ['en', "It costs 3.5 dollars, doesn't it? Yes.\n\nThe end-user said: “fine”."],
        ['fr', "Bonjour, comment vas-tu aujourd'hui ?\r\nTrès bien, merci !"],
        ['ja', '今日は良い天気です。散歩に行きましょう！ どこへ？'],
        ['th', 'สวัสดีครับ วันนี้อากาศดีมาก'],
    ])('cuts a text that grows as the whole of it would be cut (%s)', (locale, text) => {
        let tokens = splitWords('', locale);
        for (let length = 1; length <= text.length; length++) {
            tokens = extendWords(tokens, text.slice(0, length), locale);
            expect(tokens).toEqual(splitWords(text.slice(0, length), locale));
        }
    });

    it('keeps the tokens before the end that is cut again', () => {
        const before = splitWords('One two three', 'en');
        const after = extendWords(before, 'One two three four', 'en');

        expect(after).toEqual(splitWords('One two three four', 'en'));
        // From the last space on, the text is cut again.
        after.slice(0, 3).forEach((token, index) => expect(token).toBe(before[index]));
        expect(after[3]).not.toBe(before[3]);
    });
});
