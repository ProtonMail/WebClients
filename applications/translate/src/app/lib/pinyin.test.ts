import { hasChinese, toPinyin } from './pinyin';

describe('toPinyin', () => {
    it('writes each word as one, with a capital at the start', () => {
        expect(toPinyin('因为')).toBe('Yīnwèi');
    });

    it('reads traditional characters as words too', () => {
        expect(toPinyin('因為')).toBe('Yīnwèi');
        expect(toPinyin('我們')).toBe('Wǒmen');
    });

    it('uses Western punctuation and starts each sentence with a capital', () => {
        expect(toPinyin('我今天很高兴，因为天气不错。你呢？')).toBe(
            'Wǒ jīntiān hěn gāoxìng, yīnwèi tiānqì búcuò. Nǐ ne?'
        );
    });

    it('reads a character by the word it is in', () => {
        expect(toPinyin('银行')).toBe('Yínháng');
        expect(toPinyin('行走')).toBe('Xíngzǒu');
    });

    it('keeps a character with no reading as it is, without shifting the readings after it', () => {
        expect(toPinyin('银行㐀行走')).toBe('Yínháng 㐀 xíngzǒu');
    });

    it('marks off a syllable that starts with a vowel', () => {
        expect(toPinyin('西安')).toBe("Xī'ān");
    });

    it('keeps Latin text, numbers and line breaks', () => {
        expect(toPinyin('我爱 Proton。\n2026年')).toBe('Wǒ ài Proton.\n2026 nián');
    });

    it('keeps quotes against what they quote', () => {
        expect(toPinyin('他说：「不错！」')).toBe('Tā shuō: “búcuò!”');
    });
});

describe('hasChinese', () => {
    it('finds Chinese characters', () => {
        expect(hasChinese('Hello 世界')).toBe(true);
        expect(hasChinese('Hello')).toBe(false);
        expect(hasChinese('こんにちは')).toBe(false);
    });
});
