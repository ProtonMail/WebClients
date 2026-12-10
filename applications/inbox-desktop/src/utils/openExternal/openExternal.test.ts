import type { Mocked } from "vitest";
vi.mock("electron", () => ({
    app: {
        on: vi.fn(),
        isPackaged: false,
        getAppPath: vi.fn(() => "/mock/app"),
        getApplicationNameForProtocol: vi.fn(() => ""),
    },
    shell: { openExternal: vi.fn().mockResolvedValue(undefined) },
    dialog: { showMessageBox: vi.fn().mockResolvedValue({ response: 0 }) },
}));

vi.mock("../log", () => ({
    mainLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock("../sentryReport");

vi.mock("../../store/urlStore", () => ({
    getAppURL: () => ({
        account: "https://account.proton.me",
        mail: "https://mail.proton.me",
        calendar: "https://calendar.proton.me",
    }),
}));

import { app, dialog, shell } from "electron";

import { openExternalIPC, openExternalRedirect, openExternalWithoutSanitization } from "./openExternal";

const mockedApp = app as Mocked<typeof app>;
const mockedShell = shell as Mocked<typeof shell>;
const mockedDialog = dialog as Mocked<typeof dialog>;

const MEET_URL = "https://meet.proton.me/join/id-ABC123?lang=fr#pwd-SECRET";
const MEET_DESKTOP_URL = "proton-meet://meet.proton.me/join/id-ABC123?lang=fr#pwd-SECRET";

const ALLOWED_URL = "https://example.com/path";
const UNLISTED_PROTOCOL_URL = "magnet:?xt=urn:btih:abcdef";
const DISALLOWED_URL = "telnet://example.com";
const INVALID_URL = "not a url";

describe("openExternalIPC", () => {
    it("opens an allowed protocol", async () => {
        await openExternalIPC(ALLOWED_URL);

        expect(mockedDialog.showMessageBox).not.toHaveBeenCalled();
        expect(mockedShell.openExternal).toHaveBeenCalledWith(ALLOWED_URL);
    });

    it("silently blocks a disallowed protocol without prompting the user", async () => {
        await openExternalIPC(DISALLOWED_URL);

        expect(mockedDialog.showMessageBox).not.toHaveBeenCalled();
        expect(mockedShell.openExternal).not.toHaveBeenCalled();
    });

    it("silently blocks an unlisted protocol without prompting the user", async () => {
        await openExternalIPC(UNLISTED_PROTOCOL_URL);

        expect(mockedDialog.showMessageBox).not.toHaveBeenCalled();
        expect(mockedShell.openExternal).not.toHaveBeenCalled();
    });

    it("silently ignores a malformed URL", async () => {
        await openExternalIPC(INVALID_URL);

        expect(mockedDialog.showMessageBox).not.toHaveBeenCalled();
        expect(mockedShell.openExternal).not.toHaveBeenCalled();
    });
});

describe("openExternalRedirect", () => {
    it("opens an allowed protocol", async () => {
        await openExternalRedirect(ALLOWED_URL);

        expect(mockedShell.openExternal).toHaveBeenCalledWith(ALLOWED_URL);
    });

    it("asks user to confirm a blocked protocol", async () => {
        await openExternalRedirect(DISALLOWED_URL);

        expect(mockedDialog.showMessageBox).toHaveBeenCalled();
        expect(mockedShell.openExternal).toHaveBeenCalled();
    });

    it("prompts for an unlisted protocol", async () => {
        await openExternalRedirect(UNLISTED_PROTOCOL_URL);

        expect(mockedDialog.showMessageBox).toHaveBeenCalled();
        expect(mockedShell.openExternal).toHaveBeenCalled();
    });

    it("ignores a malformed URL without prompting the user", async () => {
        await openExternalRedirect(INVALID_URL);

        expect(mockedDialog.showMessageBox).not.toHaveBeenCalled();
        expect(mockedShell.openExternal).not.toHaveBeenCalled();
    });
});

describe("Meet links", () => {
    const installMeetDesktop = () => mockedApp.getApplicationNameForProtocol.mockReturnValue("Proton Meet");

    afterEach(() => {
        mockedApp.getApplicationNameForProtocol.mockReturnValue("");
    });

    it("opens a Meet link in Meet Desktop when it is installed", async () => {
        installMeetDesktop();

        await openExternalRedirect(MEET_URL);

        expect(mockedShell.openExternal).toHaveBeenCalledTimes(1);
        expect(mockedShell.openExternal).toHaveBeenCalledWith(MEET_DESKTOP_URL);
    });

    it("opens a Meet link in the browser when Meet Desktop is not installed", async () => {
        await openExternalRedirect(MEET_URL);

        expect(mockedShell.openExternal).toHaveBeenCalledTimes(1);
        expect(mockedShell.openExternal).toHaveBeenCalledWith(MEET_URL);
    });

    it("falls back to the browser when Meet Desktop fails to launch", async () => {
        installMeetDesktop();
        mockedShell.openExternal.mockRejectedValueOnce(new Error("No application"));

        await openExternalRedirect(MEET_URL);

        expect(mockedShell.openExternal).toHaveBeenNthCalledWith(1, MEET_DESKTOP_URL);
        expect(mockedShell.openExternal).toHaveBeenNthCalledWith(2, MEET_URL);
    });

    it("opens other links in the browser when Meet Desktop is installed", async () => {
        installMeetDesktop();

        await openExternalIPC(ALLOWED_URL);
        await openExternalIPC("https://mail.proton.me/u/0/inbox");

        expect(mockedShell.openExternal).toHaveBeenCalledTimes(2);
        expect(mockedShell.openExternal).toHaveBeenNthCalledWith(1, ALLOWED_URL);
        expect(mockedShell.openExternal).toHaveBeenNthCalledWith(2, "https://mail.proton.me/u/0/inbox");
    });
});

describe("openExternalWithoutSanitization", () => {
    it("opens any protocol regardless of the allow-list", async () => {
        await openExternalWithoutSanitization(DISALLOWED_URL);

        expect(mockedDialog.showMessageBox).not.toHaveBeenCalled();
        expect(mockedShell.openExternal).toHaveBeenCalledWith(DISALLOWED_URL);
    });
});
