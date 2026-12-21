const runPrivateBoot = async (pathname: string, ngcApps: string) => {
    document.documentElement.removeAttribute('data-ngc');
    document.cookie = `NgcUplift=${ngcApps}`;
    window.history.replaceState({}, '', pathname);
    vi.resetModules();
    await import('./privateBoot');
    return document.documentElement.hasAttribute('data-ngc');
};

describe('privateBoot', () => {
    beforeAll(() => {
        window.matchMedia = vi.fn().mockReturnValue({ matches: false });
    });

    it('sets the NGC uplift on the settings of an app that last had it', async () => {
        expect(await runPrivateBoot('/mail/account-password', 'proton-mail')).toBe(true);
        expect(await runPrivateBoot('/u/2/calendar', 'proton-mail.proton-calendar')).toBe(true);
        expect(await runPrivateBoot('/drive/storage', 'proton-drive')).toBe(true);
    });

    it("doesn't set it elsewhere", async () => {
        expect(await runPrivateBoot('/mail/account-password', 'proton-calendar')).toBe(false);
        expect(await runPrivateBoot('/pass/account-password', 'proton-mail')).toBe(false);
        expect(await runPrivateBoot('/mailbox', 'proton-mail')).toBe(false);
        expect(await runPrivateBoot('/u/0/account-password', 'proton-mail')).toBe(false);
    });
});
