import type { Mock } from "vitest";
import { app, shell } from "electron";
import { forgetSystemNotification, showSystemNotification } from "../notifications/showSystemNotification";
import { handleDownloads, handleShowDownload } from "./downloadNotifications";

const mockedShowSystemNotification = showSystemNotification as Mock;

const { mockSessionOn, state } = vi.hoisted(() => ({
    mockSessionOn: vi.fn(),
    state: { isWindows: false, isMac: false, flagEnabled: true },
}));

vi.mock("electron", () => ({
    app: { on: vi.fn(), dock: { downloadFinished: vi.fn() } },
    shell: { showItemInFolder: vi.fn() },
}));

vi.mock("../notifications/showSystemNotification", () => ({
    showSystemNotification: vi.fn(),
    forgetSystemNotification: vi.fn(),
}));

vi.mock("../electronSession/partitions", () => ({ appSession: () => ({ on: mockSessionOn }) }));

vi.mock("../flags/manager", () => ({
    getFeatureFlagManager: () => ({ isEnabled: () => state.flagEnabled }),
}));

vi.mock("../helpers", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../helpers")>()),
    get isWindows() {
        return state.isWindows;
    },
    get isMac() {
        return state.isMac;
    },
}));

vi.mock("../log", () => ({
    notificationLogger: { info: vi.fn(), warn: vi.fn() },
}));

const SAVE_PATH = "/Users/someone/Downloads/report.pdf";

const finishDownload = (doneState: "completed" | "cancelled" | "interrupted", savePath = SAVE_PATH) => {
    handleDownloads();
    const [, onWillDownload] = mockSessionOn.mock.calls.at(-1);
    const item = { getSavePath: () => savePath, getFilename: () => "original.pdf", once: vi.fn() };
    onWillDownload({}, item);
    const [, onDone] = item.once.mock.calls[0];
    onDone({}, doneState);
};

const shownNotification = () => mockedShowSystemNotification.mock.calls.at(-1)![0];

describe("download notifications", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Object.assign(state, { isWindows: false, isMac: false, flagEnabled: true });
    });

    it("does nothing when the feature flag is off", () => {
        state.flagEnabled = false;
        finishDownload("completed");

        expect(mockedShowSystemNotification).not.toHaveBeenCalled();
        expect(app.dock!.downloadFinished).not.toHaveBeenCalled();
    });

    it("shows a completed notification that reveals the saved file on click", () => {
        finishDownload("completed");

        expect(shownNotification().options).toEqual({ title: "Download complete", body: "report.pdf" });
        expect(app.dock!.downloadFinished).toHaveBeenCalledWith(SAVE_PATH);

        shownNotification().onClick();
        expect(shell.showItemInFolder).toHaveBeenCalledWith(SAVE_PATH);
    });

    it("on macOS, reveals the file only after the app has been activated by the click", () => {
        vi.useFakeTimers();
        state.isMac = true;
        finishDownload("completed");

        shownNotification().onClick();
        expect(shell.showItemInFolder).not.toHaveBeenCalled();

        vi.advanceTimersByTime(200);
        expect(shell.showItemInFolder).toHaveBeenCalledWith(SAVE_PATH);
        vi.useRealTimers();
    });

    it("shows a failed notification without bouncing the dock when the download is interrupted", () => {
        finishDownload("interrupted");

        expect(shownNotification().options).toEqual({ title: "Download failed", body: "report.pdf" });
        expect(app.dock!.downloadFinished).not.toHaveBeenCalled();
    });

    it("falls back to the original filename when the download fails before a save path is chosen", () => {
        finishDownload("interrupted", "");

        expect(shownNotification().options).toEqual({ title: "Download failed", body: "original.pdf" });
    });

    it("shows nothing when the save dialog is cancelled", () => {
        finishDownload("cancelled");

        expect(mockedShowSystemNotification).not.toHaveBeenCalled();
    });

    describe("on Windows", () => {
        beforeEach(() => {
            state.isWindows = true;
        });

        const getToastLaunch = () => {
            const { toastXml } = shownNotification().options;
            return toastXml.match(/launch="([^"]*)"/)![1] as string;
        };

        it("links the toast to an opaque download ID instead of the file path", () => {
            finishDownload("completed");

            const launch = getToastLaunch();
            expect(launch).toMatch(/^proton-inbox:show_download\?downloadID=[0-9a-f-]{36}$/);
            expect(launch).not.toContain("report.pdf");
            expect(shownNotification().onClick).toBeUndefined();
        });

        it("reveals the file through the deep link only once", () => {
            finishDownload("completed");
            const launch = getToastLaunch();

            expect(handleShowDownload([launch])).toBe(true);
            expect(shell.showItemInFolder).toHaveBeenCalledWith(SAVE_PATH);
            expect(forgetSystemNotification).toHaveBeenCalledWith(shownNotification().id);

            expect(handleShowDownload([launch])).toBe(false);
            expect(shell.showItemInFolder).toHaveBeenCalledTimes(1);
        });
    });

    describe("handleShowDownload", () => {
        it("lets the caller fall through for unknown download IDs and ignores path parameters", () => {
            expect(handleShowDownload(["proton-inbox:show_download?downloadID=unknown&path=/etc/passwd"])).toBe(false);
            expect(shell.showItemInFolder).not.toHaveBeenCalled();
        });

        it("does not handle other deep links", () => {
            expect(handleShowDownload(["proton-inbox:open_calendar"])).toBe(false);
        });
    });
});
