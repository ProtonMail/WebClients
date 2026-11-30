import { contextBridge, ipcRenderer } from "electron";
import type { IPCMeetMessageBroker } from "@proton/desktop/desktopTypes";
import * as Sentry from "@sentry/electron/renderer";
import { disableMouseNavigation } from "@proton/desktop/disableMouseNavigation";

Sentry.init();

contextBridge.exposeInMainWorld("ipcMeetMessageBroker", {
    send: (type, payload) => {
        ipcRenderer.send("meetClientUpdate", { type, payload });
    },
    getScreenCaptureAccess: () => ipcRenderer.invoke("meetScreenCaptureAccess:get"),
    requestScreenCaptureAccess: () => ipcRenderer.invoke("meetScreenCaptureAccess:request"),
    setLocale: (locale) => ipcRenderer.send("meetLocale:set", locale),
    setRecordingSaveInProgress: (isInProgress) => ipcRenderer.send("meetRecordingSave:set", isInProgress),
} satisfies IPCMeetMessageBroker);

disableMouseNavigation();
