import { ContentLimit, TooMuchContentError, getCodes, parse } from './content';

const toBytes = (text: string) => new TextEncoder().encode(text);

describe('parse', () => {
    it('reads commands with what they are given', () => {
        const bytes = toBytes('/F1 12 Tf [(a\\051) -20 <4142>] TJ');
        const commands = parse(bytes);
        expect(commands.map(({ op, args }) => [op, args.length])).toEqual([
            ['Tf', 2],
            ['TJ', 1],
        ]);
        expect(getCodes(bytes, commands[1], 1)).toEqual([0x61, 0x29, 0x41, 0x42]);
    });

    it.each(['[', '<<'])('gets over %s nested without end', (bracket) => {
        expect(() => parse(toBytes(bracket.repeat(200_000)))).not.toThrow();
        expect(parse(toBytes(`BT ${bracket.repeat(200_000)}`))[0].op).toBe('BT');
    });
});

describe('limits of a page', () => {
    it('stops at the number of operands a page may have, with an error that makes it a picture', () => {
        const limit = new ContentLimit();
        limit.operands = 1_000;
        expect(() => parse(toBytes('0 0 m '.repeat(400)), limit)).toThrow(TooMuchContentError);
        expect(() => parse(toBytes('0 0 m '.repeat(300)))).not.toThrow();
    });

    it('shares what is left between a page and its forms', () => {
        const limit = new ContentLimit();
        limit.operands = 8;
        parse(toBytes('1 2 3 4 re'), limit);
        expect(() => parse(toBytes('1 2 3 4 re'), limit)).toThrow(TooMuchContentError);
    });
});
