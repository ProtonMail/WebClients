import { app } from "electron";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { isMac } from "./helpers";
import { isProdEnv } from "./isProdEnv";
import { mainLogger } from "./log";

// hasProvisioningProfile returns whether the provisioning profile is setup correctly.
const hasProvisioningProfile = () => existsSync(join(process.resourcesPath, "..", "embedded.provisionprofile"));

export const enablePlatformPasskeys = () => {
    if (!isMac || !isProdEnv() || !hasProvisioningProfile()) {
        return;
    }

    mainLogger.info("Enabling platform passkeys");
    app.configureWebAuthn({ platformPasskeys: true });
};
