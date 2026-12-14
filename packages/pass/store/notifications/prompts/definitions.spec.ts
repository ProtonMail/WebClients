import { projectPrompt } from './definitions';
import { INITIAL_PROMPTS_STATE } from './reducer';

const DAY = 24 * 3_600;

describe('projectPrompt', () => {
    const online = { offlineComponents: false, online: true };
    const ledger = INITIAL_PROMPTS_STATE;

    test('projects the full descriptor for an eligible prompt', () => {
        expect(projectPrompt('offline-banner', ledger, online, 1000)).toEqual({
            id: 'offline-banner',
            title: 'Set up offline access',
            body: "Keep access to your Pass data when you're offline or when Proton servers can't be reached.",
            primary: { action: 'enable-offline', label: 'Set up offline access' },
        });
    });

    test('carries the dismiss toast only when defined', () => {
        const onpage = projectPrompt('offline-onpage', ledger, online, 1000);
        expect(onpage?.dismissToast).toBe('You can set up offline access any time in Proton Pass settings');

        const banner = projectPrompt('offline-banner', ledger, online, 1000);
        expect('dismissToast' in banner!).toBe(false);
    });

    test('returns null when the id is unknown', () => {
        expect(projectPrompt('unknown' as any, ledger, online, 1000)).toBeNull();
    });

    test('returns null when ineligible on offline components', () => {
        expect(projectPrompt('offline-banner', ledger, { offlineComponents: true, online: true }, 1000)).toBeNull();
    });

    test('returns null when offline (SRP setup requires connectivity)', () => {
        expect(projectPrompt('offline-banner', ledger, { offlineComponents: false, online: false }, 1000)).toBeNull();
    });

    test.each(['offline-banner', 'offline-onpage'] as const)('stops prompting %s after one dismissal', (id) => {
        const dismissed = { ...ledger, dismissals: { 'offline-setup': { count: 1, lastDismissedAt: 1000 } } };
        expect(projectPrompt(id, dismissed, online, Number.MAX_SAFE_INTEGER)).toBeNull();
    });

    test('holds an ignored on-page prompt back for a day after its last display', () => {
        const shown = { ...ledger, shownAt: { 'offline-onpage': 1000 } };
        expect(projectPrompt('offline-onpage', shown, online, 1000 + DAY - 1)).toBeNull();
        expect(projectPrompt('offline-onpage', shown, online, 1000 + DAY)?.id).toBe('offline-onpage');
    });

    test('does not hold back a prompt without display interval', () => {
        const shown = { ...ledger, shownAt: { 'offline-banner': 1000 } };
        expect(projectPrompt('offline-banner', shown, online, 1001)?.id).toBe('offline-banner');
    });
});
