// Local, unsigned Mac App Store dev build
module.exports = {
    appId: 'me.proton.pass.electron',
    npmRebuild: false,
    files: [
        '.webpack/**/*',
        'package.json',
        '!node_modules/**/*', // webpack bundle already contains everything
        '!.webpack/**/target/**/*', // Rust build artifacts
        '!.webpack/**/*.darwin-arm64.node', // arch-specific binaries (universal binary is used instead)
        '!.webpack/**/*.darwin-x64.node',
    ],
    mac: {
        target: {
            target: 'mas-dev',
            arch: 'universal',
        },
        icon: 'assets/logo.icns',
        identity: null, // skip code signing for local dev builds
        asarUnpack: ['**/*.node'],
    },
};
