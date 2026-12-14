import { migratePromptsLedger } from './migrate';

describe('migratePromptsLedger', () => {
    test('merges legacy per-prompt dismissals into the offline setup group', () => {
        const legacy = {
            'offline-banner': { count: 1, lastDismissedAt: 2000 },
            'offline-onpage': { count: 2, lastDismissedAt: 1000 },
        };

        expect(migratePromptsLedger(legacy)).toEqual({
            dismissals: { 'offline-setup': { count: 3, lastDismissedAt: 2000 } },
            shownAt: {},
        });
    });

    test('migrates a legacy ledger without dismissals to an empty ledger', () => {
        expect(migratePromptsLedger({})).toEqual({ dismissals: {}, shownAt: {} });
        expect(migratePromptsLedger({ 'offline-onpage': { count: 0, lastDismissedAt: 1000 } })).toEqual({ dismissals: {}, shownAt: {} });
    });

    test('keeps an already migrated ledger', () => {
        const ledger = { dismissals: { 'offline-setup': { count: 1, lastDismissedAt: 1000 } }, shownAt: {} };
        expect(migratePromptsLedger(ledger)).toBe(ledger);
    });
});
