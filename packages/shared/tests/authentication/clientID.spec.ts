import { getValidatedClientID } from '../../lib/authentication/fork/clientID';
import { ForkableApps } from '../../lib/authentication/fork/constants';
import { APPS, APPS_CONFIGURATION, type APP_NAMES } from '../../lib/constants';

describe('getValidatedClientID', () => {
    it.each([...ForkableApps])("accepts %s's own client id", (app) => {
        const { clientID } = APPS_CONFIGURATION[app];
        expect(getValidatedClientID(clientID, app)).toBe(clientID);
    });

    describe('the same product on another platform', () => {
        it.each<[APP_NAMES, string]>([
            [APPS.PROTONMAIL, 'ios-mail'],
            [APPS.PROTONMAIL, 'android-mail'],
            [APPS.PROTONMAIL, 'macos-mail'],
            [APPS.PROTONMAIL, 'windows-mail'],
            [APPS.PROTONMAIL, 'linux-mail'],
            [APPS.PROTONPASS, 'cli-pass'],
            [APPS.PROTONPASS, 'windows-pass'],
            [APPS.PROTONCALENDAR, 'android-calendar'],
            [APPS.PROTONCALENDAR, 'ios-calendar'],
            [APPS.PROTONDRIVE, 'apple_tv-drive'],
            [APPS.PROTONDRIVE, 'android_tv-drive'],
            [APPS.PROTONDRIVE, 'vega_tv-drive'],
            [APPS.PROTONDRIVE, 'external-drive'],
            [APPS.PROTONLUMO, 'linux-lumo'],
            [APPS.PROTONDOCS, 'ios-docs'],
            [APPS.PROTONVPNBROWSEREXTENSION, 'browser-vpn'],
            [APPS.PROTONPASSBROWSEREXTENSION, 'browser-pass'],
            [APPS.PROTONEXTENSION, 'browser-pass'],
        ])('accepts %s with %s', (app, clientID) => {
            expect(getValidatedClientID(clientID, app)).toBe(clientID);
        });
    });

    describe('a section of the product', () => {
        it.each<[APP_NAMES, string]>([
            [APPS.PROTONDRIVE, 'external-drive-rclone'],
            [APPS.PROTONDRIVE, 'external-drive-3rdparty'],
            [APPS.PROTONDRIVE, 'ios-drive-fileprovider'],
            [APPS.PROTONPASS, 'external-pass-my_app'],
            [APPS.PROTONMAIL, 'macos-mail-desktop'],
        ])('accepts %s with %s', (app, clientID) => {
            expect(getValidatedClientID(clientID, app)).toBe(clientID);
        });

        it.each<[APP_NAMES, string]>([
            [APPS.PROTONLUMO, 'browser-lumo-cli'],
            [APPS.PROTONLUMO, 'macos-lumo-'],
            [APPS.PROTONLUMO, 'macos-lumo-cli-beta'],
            [APPS.PROTONLUMO, 'macos-lumo-CLI'],
            [APPS.PROTONBRIDGE, 'cli-bridge-beta'],
        ])('rejects %s with %s', (app, clientID) => {
            expect(getValidatedClientID(clientID, app)).toBeUndefined();
        });
    });

    // Every client in Slim-API's `legacy-config/client/*.php` of an app that can get a fork
    describe('the clients of the API', () => {
        const apiClients: [APP_NAMES, string[]][] = [
            [APPS.PROTONMAIL, ['web-mail', 'ios-mail', 'android-mail', 'windows-mail', 'macos-mail', 'linux-mail']],
            [APPS.PROTONCONTACTS, ['web-contacts', 'ios-contacts', 'android-contacts']],
            [APPS.PROTONCALENDAR, ['web-calendar', 'ios-calendar', 'android-calendar']],
            [
                APPS.PROTONDRIVE,
                [
                    'web-drive',
                    'windows-drive',
                    'linux-drive',
                    'macos-drive',
                    'ios-drive',
                    'android-drive',
                    'cli-drive',
                    'external-drive',
                ],
            ],
            [APPS.PROTONDOCS, ['web-docs']],
            [
                APPS.PROTONPASS,
                [
                    'web-pass',
                    'linux-pass',
                    'android-pass',
                    'ios-pass',
                    'ios-pass-autofill',
                    'ios-pass-autofillextension',
                    'ios-pass-action',
                    'ios-pass-share',
                    'macos-pass',
                    'macos-pass-catalyst',
                    'windows-pass',
                    'cli-pass',
                    'external-pass',
                ],
            ],
            [APPS.PROTONPASSBROWSEREXTENSION, ['browser-pass']],
            [APPS.PROTONVPNBROWSEREXTENSION, ['browser-vpn']],
            [
                APPS.PROTONWALLET,
                ['web-wallet', 'ios-wallet', 'android-wallet', 'windows-wallet', 'macos-wallet', 'linux-wallet'],
            ],
            [
                APPS.PROTONLUMO,
                [
                    'web-lumo',
                    'ios-lumo',
                    'android-lumo',
                    'macos-lumo',
                    'windows-lumo',
                    'linux-lumo',
                    'macos-lumo-cli',
                    'windows-lumo-cli',
                    'linux-lumo-cli',
                ],
            ],
            [
                APPS.PROTONAUTHENTICATOR,
                [
                    'web-authenticator',
                    'ios-authenticator',
                    'android-authenticator',
                    'macos-authenticator',
                    'windows-authenticator',
                    'linux-authenticator',
                ],
            ],
            [APPS.PROTONMEET, ['web-meet', 'ios-meet', 'android-meet', 'windows-meet', 'macos-meet', 'linux-meet']],
            [
                APPS.PROTONSPACES,
                ['web-spaces', 'ios-spaces', 'android-spaces', 'macos-spaces', 'windows-spaces', 'linux-spaces'],
            ],
            [APPS.PROTONCONSOLE, ['web-console']],
            [APPS.PROTONTRANSLATE, ['web-translate']],
            [APPS.PROTONBRIDGE, ['windows-bridge', 'macos-bridge', 'linux-bridge']],
        ];

        it.each(apiClients)('accepts the ones of %s, and only for it', (app, clientIDs) => {
            for (const clientID of clientIDs) {
                const accepted = apiClients.filter(([other]) => getValidatedClientID(clientID, other));
                expect(
                    accepted.map(([other]) => other),
                    clientID
                ).toEqual([app]);
            }
        });
    });

    describe('another product', () => {
        it.each<[APP_NAMES, string]>([
            [APPS.PROTONMAIL, 'web-calendar'],
            [APPS.PROTONMAIL, 'macos-pass'],
            [APPS.PROTONPASS, 'macos-mail'],
            [APPS.PROTONCALENDAR, 'web-mail'],
            [APPS.PROTONDRIVE, 'web-docs'],
            [APPS.PROTONDOCS, 'web-drive'],
            [APPS.PROTONCONTACTS, 'web-mail'],
            [APPS.PROTONMAIL, 'web-contacts'],
            [APPS.PROTONPASS, 'external-drive'],
        ])('rejects %s with %s', (app, clientID) => {
            expect(getValidatedClientID(clientID, app)).toBeUndefined();
        });
    });

    describe('a product that only starts or ends like the app', () => {
        it.each<[APP_NAMES, string]>([
            [APPS.PROTONDOCS, 'web-docs-editor'],
            [APPS.PROTONDOCSEDITOR, 'web-docs'],
            [APPS.PROTONSHEETS, 'web-sheets-editor'],
            [APPS.PROTONACCOUNT, 'web-account-lite'],
            [APPS.PROTONACCOUNTLITE, 'web-account'],
            [APPS.PROTONVPN_SETTINGS, 'web-vpn'],
            [APPS.PROTONVPNBROWSEREXTENSION, 'browser-vpn-settings'],
            [APPS.PROTONMAIL, 'web-evil-mail'],
            [APPS.PROTONMAIL, 'web-mails'],
            [APPS.PROTONPASS, 'ios-passport'],
        ])('rejects %s with %s', (app, clientID) => {
            expect(getValidatedClientID(clientID, app)).toBeUndefined();
        });
    });

    describe('a browser extension and the web app of its product', () => {
        it.each<[APP_NAMES, string]>([
            [APPS.PROTONPASS, 'browser-pass'],
            [APPS.PROTONMAIL, 'browser-mail'],
            [APPS.PROTONVPN_SETTINGS, 'browser-vpn-settings'],
            [APPS.PROTONPASSBROWSEREXTENSION, 'web-pass'],
            [APPS.PROTONPASSBROWSEREXTENSION, 'macos-pass'],
            [APPS.PROTONEXTENSION, 'web-pass'],
            [APPS.PROTONVPNBROWSEREXTENSION, 'web-vpn'],
        ])('rejects %s with %s', (app, clientID) => {
            expect(getValidatedClientID(clientID, app)).toBeUndefined();
        });
    });

    describe('an app whose own client id has no platform', () => {
        const app = APPS.PROTONBRIDGE;

        it.each(['linux-bridge', 'macos-bridge', 'windows-bridge'])('accepts %s', (requested) => {
            expect(getValidatedClientID(requested, app)).toBe(requested);
        });

        it.each([
            'bridge',
            'browser-bridge',
            'macos-mail',
            'macos-bridg',
            'macos-bridges',
            // Bridge only has desktop clients
            'web-bridge',
            'ios-bridge',
            'android-bridge',
            'apple_tv-bridge',
            'cli-bridge',
            'external-bridge',
        ])('rejects %s', (requested) => {
            expect(getValidatedClientID(requested, app)).toBeUndefined();
        });
    });

    describe('a malformed client id', () => {
        it.each([
            ['empty', ''],
            ['without a platform', 'mail'],
            ['without a product', 'web-'],
            ['only a platform', 'web'],
            ['an unknown platform', 'evil-mail'],
            ['a platform that only ends like a known one', 'notweb-mail'],
            ['a platform prefixed value', 'not-web-mail'],
            ['a differently cased platform', 'iOS-mail'],
            ['a differently cased product', 'web-Mail'],
            ['a tv platform written with a dash', 'apple-tv-mail'],
            ['a double dash', 'web--mail'],
            ['a trailing dash', 'web-mail-'],
            ['a leading dash', '-web-mail'],
            ['digits', 'web-mail2'],
            ['an underscore in the product', 'web-docs_editor'],
            ['a dot', 'web-mail.evil'],
            ['a version', 'web-mail@5.0.0'],
            ['spaces around it', ' web-mail '],
            ['a trailing newline', 'web-mail\n'],
            ['a leading newline', '\nweb-mail'],
            ['a non-ascii letter', 'web-maíl'],
        ])('rejects %s', (_, clientID) => {
            expect(getValidatedClientID(clientID, APPS.PROTONMAIL)).toBeUndefined();
        });
    });
});
