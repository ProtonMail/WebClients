import { splitForWrapping } from './face';

describe('splitForWrapping', () => {
    it('splits between words in languages written without spaces', () => {
        expect(splitForWrapping('ខ្ញុំស្រលាញ់ភាសាខ្មែរ', 'km')).toEqual({ pieces: ['ខ្ញុំ', 'ស្រលាញ់', 'ភាសាខ្មែរ'], glue: '' });
        expect(splitForWrapping('ကျွန်တော်မြန်မာ', 'my').pieces).toEqual(['ကျွန်တော်', 'မြန်မာ']);
    });
});
