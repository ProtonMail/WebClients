import { app } from "electron";

export const DEEPLINK_PROTOCOL = "proton-inbox";

export const checkDeepLinks = () => {
    app.setAsDefaultProtocolClient(DEEPLINK_PROTOCOL);
};

export enum DeepLinkActions {
    OpenMail = "open_mail",
    OpenCalendar = "open_calendar",
    ShowDownload = "show_download",
}

export const findDeepLink = (argv: string[], action: DeepLinkActions): string | undefined => {
    return argv.find(
        (value: string) =>
            value.startsWith(`${DEEPLINK_PROTOCOL}://${action}`) || value.startsWith(`${DEEPLINK_PROTOCOL}:${action}`),
    );
};
