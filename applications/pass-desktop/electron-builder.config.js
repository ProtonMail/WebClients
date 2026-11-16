/* eslint-disable no-console */
const path = require('path');
const fs = require('fs-extra');
const { execSync } = require('child_process');

const BUILD_NUMBER = process.env.BUILD_NUMBER || '1';
const AUTOFILL_APPEX_PATH = path.join(
    __dirname,
    'macOS/build/Proton Pass Extensions.app/Contents/PlugIns/Proton Pass AutoFill.appex'
);
const XPC_SERVICE_PATH = path.join(
    __dirname,
    'macOS/build/Proton Pass Extensions.app/Contents/XPCServices/Proton Pass XPC Service.xpc'
);

module.exports = {
    appId: 'me.proton.pass.electron',
    buildVersion: BUILD_NUMBER,
    npmRebuild: false,
    files: [
        '.webpack/**/*',
        'package.json',
        '!node_modules/**/*', // Exclude node_modules because webpack bundle has everything
        '!.webpack/**/target/**/*', // Exclude Rust build artifacts
        '!.webpack/**/*.map', // Exclude source maps (optional, add back if need for debugging)
        '!.webpack/**/*.darwin-arm64.node', // Exclude arch-specific macOS binaries (universal binary is used instead)
        '!.webpack/**/*.darwin-x64.node', // Exclude arch-specific macOS binaries (universal binary is used instead)
    ],
    protocols: [
        {
            name: 'Proton Pass',
            schemes: ['protonpass'], // Allow the AutoFill extension to open the host app via protonpass:// URL
        },
    ],
    mac: {
        target: {
            target: 'mas',
            arch: 'universal',
        },
        x64ArchFiles: 'Contents/PlugIns/Proton Pass AutoFill.appex/**/*',
        type: 'distribution',
        hardenedRuntime: false,
        category: 'public.app-category.utilities',
        identity: 'Proton AG (2SB5Z68H26)',
        icon: 'assets/logo.icns',
        asarUnpack: ['**/*.node'],
        // Prevent electron-builder from re-signing the pre-signed AutoFill extension and XPC service
        // with wrong entitlements. They are injected in `afterPack` (before signing), so the outer app
        // signature seals them without re-signing their pre-signed bundles.
        signIgnore: ['Proton Pass XPC Service\\.xpc', 'Proton Pass AutoFill\\.appex'],
        extendInfo: {
            ITSEncryptionExportComplianceCode: 'b4d3bec3-97a5-4995-91d5-b6be046c1144',
            ITSAppUsesNonExemptEncryption: true,
        },
    },
    mas: {
        entitlements: 'mas/entitlements.mas.plist',
        entitlementsInherit: 'mas/entitlements.mas.inherit.plist',
        provisioningProfile: 'mas/MacAppStore.provisionprofile',
    },
    beforePack: async () => {
        // Verify build numbers match between host app and AutoFill extension early
        const appexInfoPlist = path.join(AUTOFILL_APPEX_PATH, 'Contents', 'Info.plist');
        const plistContent = await fs.readFile(appexInfoPlist, 'utf8');
        const buildNumberMatch = plistContent.match(/<key>CFBundleVersion<\/key>\s*<string>(\d+)<\/string>/);
        const appexBuildNumber = buildNumberMatch ? buildNumberMatch[1] : null;

        if (appexBuildNumber !== BUILD_NUMBER) {
            throw new Error(
                `Build number mismatch: Proton Pass AutoFill.appex has build number ${appexBuildNumber}, ` +
                    `but host app expects ${BUILD_NUMBER}. ` +
                    `Please rebuild the AutoFill extension with the correct build number.`
            );
        }
    },
    afterPack: async (context) => {
        // For universal builds, electron-builder packs per-arch slices into `*-temp` dirs before
        // merging. Inject only into the merged universal app so the extension is present at signing
        // time (electron-builder now builds the .pkg inside the signing step, before `afterSign`).
        if (context.appOutDir.endsWith('-temp')) return;

        // nosemgrep: path-join-resolve-traversal -- electron-builder output dir and fixed bundle names, not user input
        const appPath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
        // nosemgrep: path-join-resolve-traversal -- electron-builder output dir and fixed bundle names, not user input
        const plugInsDir = path.join(appPath, 'Contents', 'PlugIns');
        // nosemgrep: path-join-resolve-traversal -- electron-builder output dir and fixed bundle names, not user input
        const appexDest = path.join(plugInsDir, 'Proton Pass AutoFill.appex');

        console.log(`Copying pre-signed Proton Pass AutoFill.appex from ${AUTOFILL_APPEX_PATH} to ${appexDest}`);

        await fs.ensureDir(plugInsDir);
        await fs.copy(AUTOFILL_APPEX_PATH, appexDest, { overwrite: true });

        console.log('AutoFill.appex copied successfully');

        // nosemgrep: path-join-resolve-traversal -- electron-builder output dir and fixed bundle names, not user input
        const xpcServicesDir = path.join(appPath, 'Contents', 'XPCServices');
        // nosemgrep: path-join-resolve-traversal -- electron-builder output dir and fixed bundle names, not user input
        const xpcServiceDest = path.join(xpcServicesDir, 'Proton Pass XPC Service.xpc');

        console.log(`Copying pre-signed Proton Pass XPC Service.xpc from ${XPC_SERVICE_PATH} to ${xpcServiceDest}`);

        await fs.ensureDir(xpcServicesDir);
        await fs.copy(XPC_SERVICE_PATH, xpcServiceDest, { overwrite: true });

        console.log('XPC Service copied successfully');

        // Xcode can leave copied files mode 600, which App Store validation rejects (error 90255).
        // `a+rX` adds read for everyone before signing seals the bundle; it never removes bits.
        console.log(`Normalizing bundle permissions at ${appPath}`);
        execSync(`chmod -R a+rX "${appPath}"`);
        console.log('Bundle permissions normalized');
    },
};
