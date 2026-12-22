const runPublicBoot = async (url: string, systemDark: boolean) => {
    document.documentElement.removeAttribute('data-boot-theme');
    window.matchMedia = vi.fn().mockReturnValue({ matches: systemDark });
    window.history.replaceState({}, '', url);
    vi.resetModules();
    await import('./publicBoot');
    return document.documentElement.getAttribute('data-boot-theme') === 'dark';
};

describe('publicBoot', () => {
    it("marks <html> dark when the page's theme is dark", async () => {
        expect(await runPublicBoot('/login', true)).toBe(true);
        expect(await runPublicBoot('/login?theme=dark', false)).toBe(true);
        expect(await runPublicBoot('/meet/signup', false)).toBe(true);
    });

    it('marks the signups that draw their own dark layout dark', async () => {
        expect(await runPublicBoot('/business/signup', false)).toBe(true);
        expect(await runPublicBoot('/calendar/signup/business', false)).toBe(true);
        expect(await runPublicBoot('/mail/signup?theme=dark', false)).toBe(true);
    });

    it('leaves the light pages light', async () => {
        expect(await runPublicBoot('/login', false)).toBe(false);
        expect(await runPublicBoot('/mail/signup', true)).toBe(false);
        expect(await runPublicBoot('/wallet/signup', true)).toBe(false);
        expect(await runPublicBoot('/mail/signup?plan=visionary2022', true)).toBe(false);
    });
});
