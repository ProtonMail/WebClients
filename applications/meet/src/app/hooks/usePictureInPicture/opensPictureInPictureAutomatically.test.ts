import { opensPictureInPictureAutomatically } from './opensPictureInPictureAutomatically';

describe('opensPictureInPictureAutomatically', () => {
    describe('Document picture-in-picture window', () => {
        it.each([
            {
                setting: 'screenShare',
                trigger: 'screen_share_start',
                localScreenShareSurface: 'windowOrScreen',
                opens: true,
            },
            { setting: 'screenShare', trigger: 'screen_share_start', localScreenShareSurface: 'tab', opens: false },
            {
                setting: 'screenShare',
                trigger: 'browser_media_control',
                localScreenShareSurface: undefined,
                opens: false,
            },
            { setting: 'screenShare', trigger: 'browser_media_control', localScreenShareSurface: 'tab', opens: false },
            {
                setting: 'screenShare',
                trigger: 'browser_media_control',
                localScreenShareSurface: 'windowOrScreen',
                opens: true,
            },
            { setting: 'screenShare', trigger: 'window_blur', localScreenShareSurface: undefined, opens: false },
            { setting: 'screenShare', trigger: 'window_blur', localScreenShareSurface: 'windowOrScreen', opens: true },
            { setting: 'tabSwitch', trigger: 'browser_media_control', localScreenShareSurface: undefined, opens: true },
            {
                setting: 'tabSwitch',
                trigger: 'screen_share_start',
                localScreenShareSurface: 'windowOrScreen',
                opens: false,
            },
            { setting: 'tabSwitch', trigger: 'window_blur', localScreenShareSurface: 'windowOrScreen', opens: false },
            { setting: 'always', trigger: 'browser_media_control', localScreenShareSurface: undefined, opens: true },
            {
                setting: 'always',
                trigger: 'screen_share_start',
                localScreenShareSurface: 'windowOrScreen',
                opens: true,
            },
            { setting: 'always', trigger: 'screen_share_start', localScreenShareSurface: 'tab', opens: false },
            { setting: 'always', trigger: 'window_blur', localScreenShareSurface: undefined, opens: false },
            {
                setting: 'never',
                trigger: 'browser_media_control',
                localScreenShareSurface: 'windowOrScreen',
                opens: false,
            },
            {
                setting: 'never',
                trigger: 'screen_share_start',
                localScreenShareSurface: 'windowOrScreen',
                opens: false,
            },
            { setting: 'never', trigger: 'window_blur', localScreenShareSurface: 'windowOrScreen', opens: false },
        ] as const)(
            'opens: $opens for $setting on $trigger while you share: $localScreenShareSurface, whoever else shares',
            ({ setting, trigger, localScreenShareSurface, opens }) => {
                expect(
                    opensPictureInPictureAutomatically({
                        setting,
                        trigger,
                        isDocumentPictureInPicture: true,
                        isAnyoneSharing: true,
                        localScreenShareSurface,
                    })
                ).toBe(opens);
            }
        );
    });

    describe('canvas picture-in-picture', () => {
        it.each([
            { setting: 'screenShare', trigger: 'screen_share_start', isAnyoneSharing: false, opens: true },
            { setting: 'always', trigger: 'screen_share_start', isAnyoneSharing: false, opens: true },
            { setting: 'tabSwitch', trigger: 'screen_share_start', isAnyoneSharing: true, opens: false },
            { setting: 'never', trigger: 'screen_share_start', isAnyoneSharing: true, opens: false },
            { setting: 'screenShare', trigger: 'browser_media_control', isAnyoneSharing: true, opens: true },
            { setting: 'screenShare', trigger: 'browser_media_control', isAnyoneSharing: false, opens: false },
            { setting: 'tabSwitch', trigger: 'browser_media_control', isAnyoneSharing: false, opens: true },
            { setting: 'always', trigger: 'browser_media_control', isAnyoneSharing: false, opens: true },
            { setting: 'never', trigger: 'browser_media_control', isAnyoneSharing: true, opens: false },
            { setting: 'screenShare', trigger: 'window_blur', isAnyoneSharing: true, opens: true },
            { setting: 'screenShare', trigger: 'window_blur', isAnyoneSharing: false, opens: false },
            { setting: 'always', trigger: 'window_blur', isAnyoneSharing: true, opens: true },
            { setting: 'tabSwitch', trigger: 'window_blur', isAnyoneSharing: true, opens: false },
            { setting: 'never', trigger: 'window_blur', isAnyoneSharing: true, opens: false },
        ] as const)(
            'opens: $opens for $setting on $trigger while anyone shares, your tab included: $isAnyoneSharing',
            ({ setting, trigger, isAnyoneSharing, opens }) => {
                expect(
                    opensPictureInPictureAutomatically({
                        setting,
                        trigger,
                        isDocumentPictureInPicture: false,
                        isAnyoneSharing,
                        localScreenShareSurface: isAnyoneSharing ? 'tab' : undefined,
                    })
                ).toBe(opens);
            }
        );
    });
});
