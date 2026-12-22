import { c } from 'ttag';

export const getApplicationNameWithPlatform = (name: string, clientID: string) => {
    const lowerCaseClientID = clientID.toLowerCase();

    // Only as the prefix, since `cli` is short enough to appear inside a product's name
    if (lowerCaseClientID.startsWith('cli-')) {
        // translator: the command-line version of an app, e.g. "Proton Pass CLI"
        return c('Info').t`${name} CLI`;
    }

    // A client someone else built on a Proton SDK, e.g. `external-drive`
    if (lowerCaseClientID.startsWith('external-')) {
        // translator: an app built by another company that uses a Proton service, e.g. "Proton Drive (third-party app)"
        return c('Info').t`${name} (third-party app)`;
    }

    if (lowerCaseClientID.includes('windows')) {
        return c('Info').t`${name} for Windows`;
    }

    if (lowerCaseClientID.includes('macos')) {
        return c('Info').t`${name} for macOS`;
    }

    if (lowerCaseClientID.includes('linux')) {
        return c('Info').t`${name} for GNU/Linux`;
    }

    if (lowerCaseClientID.includes('ios')) {
        return c('Info').t`${name} for iOS`;
    }

    if (lowerCaseClientID.includes('android')) {
        return c('Info').t`${name} for Android`;
    }

    if (lowerCaseClientID.includes('web')) {
        return c('Info').t`${name} for Web`;
    }

    return name;
};
