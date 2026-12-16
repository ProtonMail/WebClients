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
        isEmpty: () => {
            return set.ids.length === 0;
        },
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

    describe('add', () => {
        it('extends its set with one that shares no message, and reads the entries again', () => {
            const set = fakeSet(['a']);
            const added = fakeSet(['b']);
            const session = new SearchSession(asResultSet(set), expression());
            session.find('a');
            const [readBefore] = set.entries;

            session.add(asResultSet(added));

            expect(set.extend).toHaveBeenCalledWith(added);
            expect(readBefore.free).toHaveBeenCalledTimes(1);
            expect(session.find('a')?.set).toBe(set);
            expect(session.find('b')?.set).toBe(set);
        });

        it('keeps a set that shares a message apart, its entries winning, the later added first', () => {
            const set = fakeSet(['a', 'c']);
            const first = fakeSet(['a', 'b']);
            const second = fakeSet(['b']);
            const session = new SearchSession(asResultSet(set), expression());

            session.add(asResultSet(first));
            session.add(asResultSet(second));

            expect(set.extend).not.toHaveBeenCalled();
            expect(session.find('a')?.set).toBe(first);
            expect(session.find('b')?.set).toBe(second);
            expect(session.find('c')?.set).toBe(set);
        });

        it('frees an empty set it is given', () => {
            const set = fakeSet(['a']);
            const empty = fakeSet([]);
            const session = new SearchSession(asResultSet(set), expression());

            session.add(asResultSet(empty));

            expect(empty.free).toHaveBeenCalled();
            expect(set.extend).not.toHaveBeenCalled();
        });

        it('frees the sets kept apart, and every entry it read once', () => {
            const set = fakeSet(['a']);
            const apart = fakeSet(['a']);
            const exp = expression();
            const session = new SearchSession(asResultSet(set), exp);
            session.add(asResultSet(apart));
            session.find('a');

            session.free();

            expect(set.free).toHaveBeenCalled();
            expect(apart.free).toHaveBeenCalled();
            expect(exp.free).toHaveBeenCalled();
            expect(
                [...set.entries, ...apart.entries].every((entry) => {
                    return entry.free.mock.calls.length === 1;
                })
            ).toBe(true);
        });
    });
});
