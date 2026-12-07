import type { Mock } from "vitest";
import type { ElectronNotification } from "@proton/desktop/desktopTypes";
import { notificationLogger } from "../utils/log";
import { openMail } from "../utils/view/viewManagement";
import { showSystemNotification } from "../utils/notifications/showSystemNotification";
import { showNotification, windowsToastNotification } from "./notification";

const mockedShowSystemNotification = showSystemNotification as Mock;
const mockedError = notificationLogger.error as Mock;

const { platform } = vi.hoisted(() => ({
    platform: { isWindows: true, isMac: false },
}));

vi.mock("../utils/sentryReport", () => ({ sentryReport: { reportMessage: vi.fn() } }));

vi.mock("../utils/notifications/showSystemNotification", () => ({
    showSystemNotification: vi.fn(),
    forgetSystemNotification: vi.fn(),
}));

vi.mock("electron", () => ({
    app: { on: vi.fn() },
    nativeImage: { createFromDataURL: vi.fn() },
    WebContentsView: vi.fn(),
}));

vi.mock("../utils/view/viewManagement", () => ({
    bringWindowToFront: vi.fn(),
    openCalendarWithoutReload: vi.fn(),
    getCurrentLocalID: vi.fn(() => "local-1"),
    openMail: vi.fn(),
}));

vi.mock("../utils/view/viewState", () => ({
    getMainWindow: vi.fn(),
}));

vi.mock("../utils/view/windowUtils", () => ({
    isWindowValid: vi.fn(() => true),
}));

vi.mock("../utils/log", () => ({
    ipcLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
    notificationLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock("../utils/helpers", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../utils/helpers")>()),
    get isWindows() {
        return platform.isWindows;
    },
    get isMac() {
        return platform.isMac;
    },
}));

vi.mock("../constants/resources", () => ({ getFileResourcePath: vi.fn(() => "/tmp/blank.html") }));

const baseMailPayload: ElectronNotification = {
    title: "New email received",
    body: "From: Alice - Lunch?",
    app: "mail",
    labelID: "0",
    elementID: "element-1",
    messageID: "message-1",
};

describe("windowsToastNotification", () => {
    it("interpolates benign title and body into the text elements", () => {
        const { toastXml } = windowsToastNotification(baseMailPayload, "uuid-1", "local-1");

        expect(toastXml).toContain(`<text id="1">New email received</text>`);
        expect(toastXml).toContain(`<text id="2">From: Alice - Lunch?</text>`);
    });

    it("escapes a markup injection payload in the body instead of emitting raw tags", () => {
        const malicious = `</text><actions><action content="pwn" arguments="evil:uri" activationType="protocol"/></actions><text>`;
        const { toastXml } = windowsToastNotification({ ...baseMailPayload, body: malicious }, "uuid-1", "local-1");

        expect(toastXml).not.toContain("<actions>");
        expect(toastXml).not.toContain("<action ");
        expect(toastXml).toContain("&lt;actions&gt;");
    });

    it("escapes the ampersand separators in the launch attribute", () => {
        const { toastXml } = windowsToastNotification(baseMailPayload, "uuid-1", "local-1");

        const launch = toastXml.match(/launch="([^"]*)"/)?.[1];
        expect(launch).toBeDefined();
        expect(launch).toContain("&amp;");
        expect(launch).not.toMatch(/&(?!amp;)/);
    });
});

const shownNotification = () => mockedShowSystemNotification.mock.calls[0][0];

describe("showNotification", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Object.assign(platform, { isWindows: true, isMac: false });
    });

    it("shows a Windows toast whose launch URL carries the notification ID", async () => {
        await showNotification(baseMailPayload);

        const { id, options, onClick } = shownNotification();
        expect(options.toastXml).toContain(`notificationID=${id}`);
        expect(onClick).toBeUndefined();
    });

    it("strips bidi control characters before showing the notification", async () => {
        await showNotification({ ...baseMailPayload, body: "From: Bob\u202E - Invoice txt.exe" });

        const { toastXml } = shownNotification().options;
        expect(toastXml).toContain("From: Bob - Invoice txt.exe");
        expect(toastXml).not.toContain("\u202E");
    });

    it("rejects a payload with an unknown app without showing anything", async () => {
        await showNotification({ ...baseMailPayload, app: "drive" as ElectronNotification["app"] });

        expect(mockedShowSystemNotification).not.toHaveBeenCalled();
        expect(mockedError).toHaveBeenCalled();
    });

    it("rejects a payload with unexpected extra keys", async () => {
        await showNotification({ ...baseMailPayload, injected: "<toast/>" } as ElectronNotification);

        expect(mockedShowSystemNotification).not.toHaveBeenCalled();
        expect(mockedError).toHaveBeenCalled();
    });

    it("on macOS, opens the mail when the notification is clicked", async () => {
        Object.assign(platform, { isWindows: false, isMac: true });
        await showNotification(baseMailPayload);

        const { options, onClick } = shownNotification();
        expect(options).toEqual({ title: baseMailPayload.title, body: baseMailPayload.body });

        onClick();
        expect(openMail).toHaveBeenCalledWith("0", "element-1", "message-1");
    });
});
