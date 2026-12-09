import type { Expression, ResultSet } from '@proton/proton-foundation-search';

import { SearchSession } from './SearchSession';

/** a set whose `results()` returns fresh entries for `ids`, like foundation-search's */
const fakeSet = (ids: string[]) => {
    const set = {
        ids: [...ids],
        entries: [] as { identifier: () => string; free: ReturnType<typeof vi.fn> }[],
        results: vi.fn(() => {
            return set.ids.map((id) => {
                const entry = {
                    identifier: () => {
                        return id;
                    },
                    free: vi.fn(),
                };
                set.entries.push(entry);
                return entry;
            });
        }),
        free: vi.fn(),
        extend: vi.fn((other: { ids: string[] }) => {
            set.ids.push(...other.ids);
        }),
    };
    return set;
};

const asResultSet = (set: ReturnType<typeof fakeSet>) => {
    return set as unknown as ResultSet;
};

const expression = () => {
    return { free: vi.fn() } as unknown as Expression;
};

describe('SearchSession', () => {
    it('finds an entry with the set it comes from, reading the entries once', () => {
        const set = fakeSet(['a', 'b']);
        const session = new SearchSession(asResultSet(set), expression());

        expect(session.find('a')?.set).toBe(set);
        expect(session.find('b')?.entry.identifier()).toBe('b');
        expect(session.find('c')).toBeUndefined();
        expect(set.results).toHaveBeenCalledTimes(1);
    });

    it('frees its set, entries and expression', () => {
        const set = fakeSet(['a', 'b']);
        const exp = expression();
        const session = new SearchSession(asResultSet(set), exp);
        session.find('a');

        session.free();

        expect(set.free).toHaveBeenCalled();
        expect(exp.free).toHaveBeenCalled();
        expect(set.entries).toHaveLength(2);
        expect(
            set.entries.every((entry) => {
                return entry.free.mock.calls.length === 1;
            })
        ).toBe(true);
    });

    it('finds the entries of a bucket added after it read them, and frees the entries it read', () => {
        const set = fakeSet(['a']);
        const session = new SearchSession(asResultSet(set), expression());
        expect(session.find('b')).toBeUndefined();
        const [readBefore] = set.entries;

        session.extend(asResultSet(fakeSet(['b'])));

        expect(readBefore.free).toHaveBeenCalledTimes(1);
        expect(session.find('a')?.entry.identifier()).toBe('a');
        expect(session.find('b')?.entry.identifier()).toBe('b');
        expect(set.results).toHaveBeenCalledTimes(2);
    });
});
