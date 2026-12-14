import { MAIL_UPSELL_PATHS, UPSELL_COMPONENT } from '@proton/shared/lib/constants';
import { getUpsellRef } from '@proton/shared/lib/helpers/ref';

import * as composerAssistantConfigModule from '../configs/getUpsellModalComposerAssistantConfig';
import * as defaultConfigModule from '../configs/getUpsellModalDefaultConfig';
import * as freeUserConfigModule from '../configs/getUpsellModalFreeUserConfig';
import * as passAliasesConfigModule from '../configs/getUpsellModalPassAliasesConfig';
import * as protonSentinelConfigModule from '../configs/getUpsellModalProtonSentinelConfig';
import { getMailUpsellConfig } from './getUpsellModalConfig';

vi.mock('../configs/getUpsellModalComposerAssistantConfig');
vi.mock('../configs/getUpsellModalDefaultConfig');
vi.mock('../configs/getUpsellModalFreeUserConfig');
vi.mock('../configs/getUpsellModalPassAliasesConfig');
vi.mock('../configs/getUpsellModalProtonSentinelConfig');

const getSpies = () => {
    return {
        composerAssistantConfig: vi.spyOn(composerAssistantConfigModule, 'getUpsellModalComposerAssistantConfig'),
        protonSentinelConfig: vi.spyOn(protonSentinelConfigModule, 'getUpsellModalProtonSentinelConfig'),
        defaultConfig: vi.spyOn(defaultConfigModule, 'getUpsellModalDefaultConfig'),
        freeUserConfig: vi.spyOn(freeUserConfigModule, 'getUpsellModalFreeUserConfig'),
        passAliasesConfig: vi.spyOn(passAliasesConfigModule, 'getUpsellModalPassAliasesConfig'),
    };
};

const getPassAliasesUpsellRef = (component: UPSELL_COMPONENT) => {
    return getUpsellRef({
        app: 'upsell_mail-',
        component,
        feature: MAIL_UPSELL_PATHS.PASS_ALIASES,
    });
};

describe('getMailUpsellConfig', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('Should call the composer assistant upsell config', () => {
        const config = getMailUpsellConfig({
            upsellRef: getUpsellRef({
                app: 'upsell_mail-',
                feature: MAIL_UPSELL_PATHS.ASSISTANT_COMPOSER,
            }),
            // @ts-expect-error
            user: { isFree: true },
        });

        const { composerAssistantConfig, protonSentinelConfig, defaultConfig, freeUserConfig } = getSpies();

        expect(config).toBeDefined();
        expect(composerAssistantConfig).toHaveBeenCalled();
        expect(protonSentinelConfig).not.toHaveBeenCalled();
        expect(defaultConfig).not.toHaveBeenCalled();
        expect(freeUserConfig).not.toHaveBeenCalled();
    });

    it('Should call the proton sentinel upsell config', () => {
        const config = getMailUpsellConfig({
            upsellRef: getUpsellRef({
                app: 'upsell_mail-',
                feature: MAIL_UPSELL_PATHS.PROTON_SENTINEL,
            }),
            // @ts-expect-error
            user: { isFree: true },
        });

        const { composerAssistantConfig, protonSentinelConfig, defaultConfig, freeUserConfig } = getSpies();

        expect(config).toBeDefined();
        expect(composerAssistantConfig).not.toHaveBeenCalled();
        expect(protonSentinelConfig).toHaveBeenCalled();
        expect(defaultConfig).not.toHaveBeenCalled();
        expect(freeUserConfig).not.toHaveBeenCalled();
    });

    it('Should call the free upsell config', () => {
        // @ts-expect-error - not all params are needed
        const config = getMailUpsellConfig({ upsellRef: undefined, user: { isFree: true } });

        const { composerAssistantConfig, protonSentinelConfig, defaultConfig, freeUserConfig } = getSpies();

        expect(config).toBeDefined();
        expect(composerAssistantConfig).not.toHaveBeenCalled();
        expect(protonSentinelConfig).not.toHaveBeenCalled();
        expect(defaultConfig).not.toHaveBeenCalled();
        expect(freeUserConfig).toHaveBeenCalled();
    });

    it('Should call the default upsell config', () => {
        // @ts-expect-error - not all params are needed
        const config = getMailUpsellConfig({ upsellRef: undefined, user: { isFree: false } });

        const { composerAssistantConfig, protonSentinelConfig, defaultConfig, freeUserConfig } = getSpies();

        expect(config).toBeDefined();
        expect(composerAssistantConfig).not.toHaveBeenCalled();
        expect(protonSentinelConfig).not.toHaveBeenCalled();
        expect(defaultConfig).toHaveBeenCalled();
        expect(freeUserConfig).not.toHaveBeenCalled();
    });

    it.each([
        { entryPoint: 'pop-up', component: UPSELL_COMPONENT.MODAL },
        { entryPoint: 'tip', component: UPSELL_COMPONENT.TIP },
    ])('uses the pass aliases config for a free user from the aliases $entryPoint', ({ component }) => {
        // @ts-expect-error - not all params are needed
        getMailUpsellConfig({ upsellRef: getPassAliasesUpsellRef(component), user: { isFree: true } });

        const { freeUserConfig, passAliasesConfig } = getSpies();

        expect(passAliasesConfig).toHaveBeenCalled();
        expect(freeUserConfig).not.toHaveBeenCalled();
    });

    it('uses the default config for a paid user from the aliases pop-up', () => {
        getMailUpsellConfig({
            upsellRef: getPassAliasesUpsellRef(UPSELL_COMPONENT.MODAL),
            // @ts-expect-error - not all params are needed
            user: { isFree: false },
        });

        const { defaultConfig, passAliasesConfig } = getSpies();

        expect(defaultConfig).toHaveBeenCalled();
        expect(passAliasesConfig).not.toHaveBeenCalled();
    });
});
