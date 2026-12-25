import { app } from "electron";
import { existsSync } from "node:fs";
import { enablePlatformPasskeys } from "./passkeys";

const RESOURCES_PATH = "/Applications/Proton Mail.app/Contents/Resources";

const { env } = vi.hoisted(() => ({ env: { isMac: true, isProd: true } }));

vi.mock("electron", () => ({ app: { configureWebAuthn: vi.fn() } }));
vi.mock("node:fs", () => ({ existsSync: vi.fn() }));
vi.mock("./log", () => ({ mainLogger: { info: vi.fn() } }));
vi.mock("./isProdEnv", () => ({ isProdEnv: () => env.isProd }));
vi.mock("./helpers", () => ({
    get isMac() {
        return env.isMac;
    },
}));

describe("enablePlatformPasskeys", () => {
    const processWithResources = process as NodeJS.Process & { resourcesPath?: string };
    const originalResourcesPath = processWithResources.resourcesPath;

    beforeEach(() => {
        processWithResources.resourcesPath = RESOURCES_PATH;
        vi.mocked(existsSync).mockReturnValue(true);
        env.isMac = true;
        env.isProd = true;
    });

    afterEach(() => {
        processWithResources.resourcesPath = originalResourcesPath;
    });

    it("turns passkeys on in a provisioned production build on macOS", () => {
        enablePlatformPasskeys();

        expect(existsSync).toHaveBeenCalledWith("/Applications/Proton Mail.app/Contents/embedded.provisionprofile");
        expect(app.configureWebAuthn).toHaveBeenCalledExactlyOnceWith({ platformPasskeys: true });
    });

    it.each([
        ["on Windows and Linux", () => (env.isMac = false)],
        ["outside production", () => (env.isProd = false)],
        ["without a provisioning profile", () => vi.mocked(existsSync).mockReturnValue(false)],
    ])("leaves passkeys off %s", (_name, arrange) => {
        arrange();

        enablePlatformPasskeys();

        expect(app.configureWebAuthn).not.toHaveBeenCalled();
    });
});
