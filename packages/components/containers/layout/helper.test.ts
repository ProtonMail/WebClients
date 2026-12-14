import { IcAlias } from '@proton/icons/icons/IcAlias';

import { getIsSectionAvailable, getIsSubsectionAvailable } from './helper';
import type { SectionConfig, SubSectionConfig } from './interface';

describe('getIsSubsectionAvailable', () => {
    it('returns true when `available` is undefined', () => {
        const config: SubSectionConfig = {
            id: 'test-id',
        };

        const result = getIsSubsectionAvailable(config);

        expect(result).toBe(true);
    });

    it('returns true when `available` is true', () => {
        const config: SubSectionConfig = {
            id: 'test-id',
            available: true,
        };

        const result = getIsSubsectionAvailable(config);

        expect(result).toBe(true);
    });

    it('returns false when `available` is false', () => {
        const config: SubSectionConfig = {
            id: 'test-id',
            available: false,
        };

        const result = getIsSubsectionAvailable(config);

        expect(result).toBe(false);
    });
});

describe('getIsSectionAvailable', () => {
    describe('available property', () => {
        it('returns true when `available` is undefined', () => {
            const config: SectionConfig = {
                id: 'test-id',
                to: '',
                icon: IcAlias,
                text: '',
                subsections: [{ id: '' }],
            };

            const result = getIsSectionAvailable(config);

            expect(result).toBe(true);
        });

        it('returns true when `available` is true', () => {
            const config: SectionConfig = {
                id: 'test-id',
                to: '',
                icon: IcAlias,
                text: '',
                available: true,
                subsections: [{ id: '' }],
            };

            const result = getIsSectionAvailable(config);

            expect(result).toBe(true);
        });

        it('returns false when `available` is false', () => {
            const config: SectionConfig = {
                id: 'test-id',
                to: '',
                icon: IcAlias,
                text: '',
                available: false,
                subsections: [{ id: '' }],
            };

            const result = getIsSectionAvailable(config);

            expect(result).toBe(false);
        });
    });

    describe('subsections prop', () => {
        it('returns true when `subsections` is undefined', () => {
            const config: SectionConfig = {
                id: 'test-id',
                to: '',
                icon: IcAlias,
                text: '',
                available: true,
            };

            const result = getIsSectionAvailable(config);

            expect(result).toBe(true);
        });

        it('returns true when all `subsections` are available', () => {
            const config: SectionConfig = {
                id: 'test-id',
                to: '',
                icon: IcAlias,
                text: '',
                available: true,
                subsections: [
                    { id: '1', available: true },
                    { id: '2', available: true },
                ],
            };

            const result = getIsSectionAvailable(config);

            expect(result).toBe(true);
        });

        it('returns true when some `subsections` are available', () => {
            const config: SectionConfig = {
                id: 'test-id',
                to: '',
                icon: IcAlias,
                text: '',
                available: true,
                subsections: [
                    { id: '1', available: false },
                    { id: '2', available: true },
                ],
            };

            const result = getIsSectionAvailable(config);

            expect(result).toBe(true);
        });

        it('returns false when no `subsections` are available', () => {
            const config: SectionConfig = {
                id: 'test-id',
                to: '',
                icon: IcAlias,
                text: '',
                available: true,
                subsections: [
                    { id: '1', available: false },
                    { id: '2', available: false },
                ],
            };

            const result = getIsSectionAvailable(config);

            expect(result).toBe(false);
        });
    });

    describe('subroutes', () => {
        const subroute = (id: string, available?: boolean) => ({ id, text: id, to: `/${id}`, available });
        const baseConfig: SectionConfig = { id: 'test-id', to: '', icon: IcAlias, text: '' };

        it('returns true when a subroute in a group is available', () => {
            const config: SectionConfig = {
                ...baseConfig,
                subrouteGroups: {
                    first: { id: 'first', title: '', subroutes: { a: subroute('a', false) } },
                    second: { id: 'second', title: '', subroutes: { b: subroute('b', false), c: subroute('c') } },
                },
            };

            expect(getIsSectionAvailable(config)).toBe(true);
        });

        it('returns false when no subroute in any group is available', () => {
            const config: SectionConfig = {
                ...baseConfig,
                subrouteGroups: {
                    first: { id: 'first', title: '', subroutes: { a: subroute('a', false) } },
                    second: { id: 'second', title: '', subroutes: { b: subroute('b', false) } },
                },
            };

            expect(getIsSectionAvailable(config)).toBe(false);
        });

        it('checks ungrouped `subroutes` too', () => {
            expect(getIsSectionAvailable({ ...baseConfig, subroutes: { a: subroute('a', false) } })).toBe(false);
            expect(getIsSectionAvailable({ ...baseConfig, subroutes: { a: subroute('a') } })).toBe(true);
        });

        it('returns true when only the subsections are available', () => {
            const config: SectionConfig = {
                ...baseConfig,
                subsections: [{ id: '1' }],
                subrouteGroups: { first: { id: 'first', title: '', subroutes: { a: subroute('a', false) } } },
            };

            expect(getIsSectionAvailable(config)).toBe(true);
        });

        it('still returns false when the section itself is turned off', () => {
            const config: SectionConfig = {
                ...baseConfig,
                available: false,
                subrouteGroups: { first: { id: 'first', title: '', subroutes: { a: subroute('a') } } },
            };

            expect(getIsSectionAvailable(config)).toBe(false);
        });
    });
});
