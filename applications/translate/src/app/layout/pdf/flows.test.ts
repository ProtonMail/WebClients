import { divide } from './flows';

describe('divide', () => {
    it('divides between words, in the given shares', () => {
        expect(divide('one two three four', [0.5, 0.5])).toEqual(['one two', 'three four']);
        expect(divide('one two three four', [0.2, 0.5, 0.3])).toEqual(['one', 'two three', 'four']);
    });

    it('closes open tags, and opens them again in the next part', () => {
        expect(divide('a <x1>bold <x2>and red</x2> word</x1> here', [0.45, 0.55])).toEqual([
            'a <x1>bold <x2>and </x2></x1>',
            '<x1><x2>red</x2> word</x1> here',
        ]);
    });
});
