import { getHasSidebarBackButton } from './sidebarBackButton';

describe('getHasSidebarBackButton', () => {
    it.each([
        ['/u/0/mail/general', true],
        ['/u/12/calendar', true],
        ['/mail', true],
        ['/u/0/dashboard', false],
        ['/u/0/vpn/dashboard', false],
        ['/mailbox', false],
        ['/', false],
    ])('%s → %s', (pathname, expected) => {
        expect(getHasSidebarBackButton(pathname)).toBe(expected);
    });
});
