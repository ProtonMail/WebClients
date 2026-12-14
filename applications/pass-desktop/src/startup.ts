import noop from '@proton/utils/noop';

import { setupIpcHandlers as autotype } from './lib/autotype';
import biometrics from './lib/biometrics';
import { setupIpcHandlers as client } from './lib/client';
import { setupIpcHandlers as clipboard } from './lib/clipboard/clipboard.ipc';
import contextMenu from './lib/context-menu';
import { setupIpcHandlers as info } from './lib/install-info';
import { setupIpcHandlers as nativeMacOS } from './lib/native-macos';
import { setupInstallReportHandler } from './lib/native-messaging/install-report';
import { nativeMessaging, removeNativeMessagingManifests } from './lib/native-messaging/startup';
import { setupIpcHandlers as navigation } from './lib/navigation';
import { setupIpcHandlers as sshAgent } from './lib/ssh-agent';
import { setupIpcHandlers as sessionStorage } from './lib/storage/storage.ipc';
import { system } from './lib/system';
import { setupIpcHandlers as theming } from './lib/theming';
import { setupIpcHandlers as update } from './lib/updater/ipc';
import { setupIpcHandlers as window } from './lib/window';
import type { PassElectronContext } from './types';
import { isE2E, isLinux } from './utils/platform';
import { handleSquirrelEvents } from './utils/squirrel';

export const startup = async (app: Electron.App, ctx: PassElectronContext) => {
    // Handle creating/removing shortcuts on Windows when installing/uninstalling.
    await handleSquirrelEvents();

    // Initialize IPC handlers
    window(() => ctx.window);
    system(() => ctx.window);
    biometrics(() => ctx.window);
    navigation(ctx);
    sessionStorage(() => ctx.session);
    client();
    clipboard();
    if (BUILD_TARGET === 'darwin') {
        nativeMacOS(() => ctx.window);
    }
    info();
    theming();
    autotype(() => ctx.window);
    contextMenu(() => ctx.window);
    sshAgent(() => ctx.window);
    update(
        () => ctx.window,
        () => ctx.session
    );

    /** Native messaging only serves desktop unlock, which Linux doesn't support:
     * the Linux package ships no host. Supporting it means shipping the host first. */
    const skipNativeMessaging = isE2E() || isLinux();

    const resolveInstallReport = setupInstallReportHandler();
    if (skipNativeMessaging) resolveInstallReport([]);
    if (isLinux()) void removeNativeMessagingManifests();

    const shutdownNativeMessaging = skipNativeMessaging
        ? noop
        : await nativeMessaging(app, () => ctx.window, resolveInstallReport);

    // Return cleanup function
    return async () => {
        await shutdownNativeMessaging();
    };
};
