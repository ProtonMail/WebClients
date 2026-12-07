import type { Mock } from "vitest";
import { app } from "electron";
import { bringWindowToFront } from "../view/viewManagement";
import { handleOpenMail } from "../protocol/deep_links";
import { handleShowDownload } from "../downloads/downloadNotifications";
import { handleSecondInstance } from "./second-instance";

vi.mock("electron", () => ({ app: { on: vi.fn() } }));
vi.mock("../log", () => ({ mainLogger: { info: vi.fn() } }));
vi.mock("../view/viewManagement", () => ({ bringWindowToFront: vi.fn() }));
vi.mock("../urls/mailtoLinks", () => ({ handleMailToUrls: vi.fn() }));
vi.mock("../protocol/deep_links", () => ({ handleOpenMail: vi.fn(), handleOpenCalendar: vi.fn() }));
vi.mock("../../ipc/notification", () => ({
    cleanupDeeplinkNotifications: vi.fn(),
    DeepLinkNotificationSource: { DEEP_LINK: "deep-link" },
}));
vi.mock("../protocol/mailto", () => ({ getMailtoArg: vi.fn() }));
vi.mock("../downloads/downloadNotifications", () => ({ handleShowDownload: vi.fn() }));

const SHOW_DOWNLOAD_ARGV = ["proton-inbox:show_download?downloadID=some-id"];

const runSecondInstance = (argv: string[]) => {
    handleSecondInstance();
    const [, onSecondInstance] = (app.on as Mock).mock.calls.at(-1);
    onSecondInstance({}, argv);
};

describe("handleSecondInstance", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("reveals a download without raising the main window over the file manager", () => {
        (handleShowDownload as Mock).mockReturnValue(true);

        runSecondInstance(SHOW_DOWNLOAD_ARGV);

        expect(handleShowDownload).toHaveBeenCalledWith(SHOW_DOWNLOAD_ARGV);
        expect(bringWindowToFront).not.toHaveBeenCalled();
        expect(handleOpenMail).not.toHaveBeenCalled();
    });

    it("raises the main window when the download link is stale", () => {
        (handleShowDownload as Mock).mockReturnValue(false);

        runSecondInstance(SHOW_DOWNLOAD_ARGV);

        expect(bringWindowToFront).toHaveBeenCalled();
    });
});
