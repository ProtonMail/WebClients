import { EventEmitter } from "node:events";
import type { WebContents, WebContentsView } from "electron";
import { handleWebContents } from "./webContents";
import { showView } from "./viewManagement";
import { setCurrentViewID, viewMap } from "./viewState";

vi.mock("electron", () => ({
    shell: { openExternal: vi.fn() },
    BrowserWindow: { fromWebContents: vi.fn() },
}));

vi.mock("../../store/urlStore", () => ({
    getAppURL: () => ({ account: "https://account.proton.me", meet: "https://meet.proton.me" }),
}));

vi.mock("../log", () => {
    const logger = { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() };
    return { mainLogger: logger, viewLogger: () => logger, sanitizeUrlForLogging: (url: string) => url };
});

vi.mock("./viewManagement", () => ({
    showView: vi.fn(),
    resetHiddenViews: vi.fn(),
    showNetworkErrorPage: vi.fn(),
}));

const MEET_JOIN_URL = "https://meet.proton.me/u/0/join/id-ABC";

const createView = () => {
    const webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler: vi.fn() }) as unknown as WebContents;
    handleWebContents(webContents);
    return { webContents } as WebContentsView;
};

const navigate = (view: WebContentsView, url: string) => {
    const details = { url, preventDefault: vi.fn() };
    view.webContents.emit("will-navigate", details);
    return details;
};

viewMap.meet = createView();
viewMap.account = createView();

describe("will-navigate to a Meet URL", () => {
    it("lets a page in the meet view reload itself", () => {
        setCurrentViewID("meet");

        const details = navigate(viewMap.meet!, MEET_JOIN_URL);

        expect(details.preventDefault).not.toHaveBeenCalled();
        expect(showView).not.toHaveBeenCalled();
    });

    it("moves a Meet URL opened from the account view to the meet view", () => {
        setCurrentViewID("account");

        const details = navigate(viewMap.account!, MEET_JOIN_URL);

        expect(details.preventDefault).toHaveBeenCalledTimes(1);
        expect(showView).toHaveBeenCalledWith("meet", MEET_JOIN_URL);
    });
});
