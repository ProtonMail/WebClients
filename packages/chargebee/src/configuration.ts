import { sanitizeChargebeeCssVariables } from '../lib/css-variables';
import { sanitizeObject } from '../lib/sanitize-object';
import {
    type CbCardConfig,
    type CbIframeConfig,
    type ChargebeeIframeType,
    type Translations,
    translationKeysSet,
} from '../lib/types';

let configuration: CbIframeConfig | null = null;

export function getConfiguration(): CbIframeConfig {
    if (!configuration) {
        throw new Error('Configuration is not set');
    }
    return configuration;
}

function sanitizeSharedConfig(configInput: CbIframeConfig) {
    const allowedKeys = new Set(['paymentMethodType', 'publishableKey', 'site', 'domain', 'themeType'] as const);
    return sanitizeObject(configInput, allowedKeys);
}

function getCardConfiguration(configInput: CbCardConfig): CbIframeConfig {
    const sharedConfig = sanitizeSharedConfig(configInput);

    const cardProps: Partial<CbCardConfig> = {};

    const allowedRenderModes: CbCardConfig['renderMode'][] = ['one-line', 'two-line', 'expanded'];
    if (configInput.renderMode && allowedRenderModes.includes(configInput.renderMode)) {
        cardProps.renderMode = configInput.renderMode;
    }

    cardProps.cssVariables = sanitizeChargebeeCssVariables(configInput.cssVariables);

    cardProps.translations = sanitizeObject<Translations>(configInput.translations, translationKeysSet);

    return { ...sharedConfig, ...cardProps };
}

function getConfigWithoutExtraProperties(configInput: Exclude<CbIframeConfig, CbCardConfig>): CbIframeConfig {
    return sanitizeSharedConfig(configInput);
}

const allowedPaymentMethodTypes = {
    card: true,
    paypal: true,
    'saved-card': true,
    'direct-debit': true,
    'apple-pay': true,
    'google-pay': true,
    ideal: true,
} satisfies Record<ChargebeeIframeType, true>;

export function setConfiguration(config: CbIframeConfig) {
    if (
        !config ||
        typeof config.paymentMethodType !== 'string' ||
        !Object.prototype.hasOwnProperty.call(allowedPaymentMethodTypes, config.paymentMethodType)
    ) {
        // oxlint-disable-next-line no-console
        console.error('Invalid configuration type', config?.paymentMethodType);
        return;
    }

    if (config.paymentMethodType === 'card') {
        configuration = getCardConfiguration(config);
    } else {
        configuration = getConfigWithoutExtraProperties(config);
    }
}
