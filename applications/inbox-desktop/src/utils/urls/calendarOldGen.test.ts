import { getCalendarOldGenRedirectURL } from "./calendarOldGen";

const mockIsEnabled = vi.fn();

vi.mock("../config", () => ({}));

vi.mock("../../store/urlStore", () => ({
    getAppURL: () => ({
        account: "https://account.proton.me",
        mail: "https://mail.proton.me",
        calendar: "https://calendar.proton.me",
    }),
}));

vi.mock("../flags/manager", () => ({
    getFeatureFlagManager: () => ({ isEnabled: mockIsEnabled }),
}));

vi.mock("../electronSession/webRequestRouter", () => ({
    webRequestRouter: { setRedirectResolver: vi.fn() },
}));

const request = (url: string, resourceType = "mainFrame") =>
    ({ url, resourceType }) as Electron.OnBeforeRequestListenerDetails;

describe("getCalendarOldGenRedirectURL", () => {
    beforeEach(() => {
        mockIsEnabled.mockReturnValue(false);
    });

    it("should add gen=old to calendar page loads", () => {
        expect(getCalendarOldGenRedirectURL(request("https://calendar.proton.me/u/0/week"))).toBe(
            "https://calendar.proton.me/u/0/week?gen=old",
        );
    });

    it("should keep the existing query params", () => {
        expect(getCalendarOldGenRedirectURL(request("https://calendar.proton.me/u/0/?action=create-booking"))).toBe(
            "https://calendar.proton.me/u/0/?action=create-booking&gen=old",
        );
    });

    it("should keep the encoding of the existing query params", () => {
        expect(getCalendarOldGenRedirectURL(request("https://calendar.proton.me/u/0/week?q=a%20b"))).toBe(
            "https://calendar.proton.me/u/0/week?q=a%20b&gen=old",
        );
    });

    it("should replace another gen value with old", () => {
        expect(getCalendarOldGenRedirectURL(request("https://calendar.proton.me/u/0?gen=new"))).toBe(
            "https://calendar.proton.me/u/0?gen=old",
        );
    });

    it("should not redirect when gen=old is already set", () => {
        expect(getCalendarOldGenRedirectURL(request("https://calendar.proton.me/u/0?gen=old"))).toBeUndefined();
    });

    it("should not redirect other apps", () => {
        expect(getCalendarOldGenRedirectURL(request("https://mail.proton.me/u/0/inbox"))).toBeUndefined();
    });

    it("should not redirect calendar subresources or iframes", () => {
        expect(
            getCalendarOldGenRedirectURL(request("https://calendar.proton.me/assets/index.js", "script")),
        ).toBeUndefined();
        expect(getCalendarOldGenRedirectURL(request("https://calendar.proton.me/u/0", "subFrame"))).toBeUndefined();
    });

    it("should not redirect when the kill switch is enabled", () => {
        mockIsEnabled.mockReturnValue(true);

        expect(getCalendarOldGenRedirectURL(request("https://calendar.proton.me/u/0/week"))).toBeUndefined();
    });
});
