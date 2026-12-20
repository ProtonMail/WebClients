import { isOneOf } from './guards';

const STORAGE_KEY = 'translate:pdf-arrangement:v1';

const ARRANGEMENTS = ['book', 'list'] as const;

export type Arrangement = (typeof ARRANGEMENTS)[number];

const DEFAULT_ARRANGEMENT: Arrangement = 'book';

export const parseArrangement = (value: unknown): Arrangement =>
    isOneOf(value, ARRANGEMENTS) ? value : DEFAULT_ARRANGEMENT;

export const loadArrangement = (): Arrangement => {
    try {
        return parseArrangement(window.localStorage.getItem(STORAGE_KEY));
    } catch {
        return DEFAULT_ARRANGEMENT;
    }
};

export const saveArrangement = (arrangement: Arrangement) => {
    try {
        window.localStorage.setItem(STORAGE_KEY, arrangement);
    } catch {
        // Storage can be full or blocked (private browsing). The arrangement is optional.
    }
};
