import { c } from 'ttag';

export interface GatewayNameRule {
    id: string;
    label: string;
    met: boolean;
}

const GATEWAY_NAME_MIN = 3;
const GATEWAY_NAME_MAX = 20;

export const getGatewayNameRules = (name: string, otherGatewayNames: readonly string[] = []): GatewayNameRule[] => {
    const trimmed = name.trim();

    return [
        {
            id: 'length',
            label: c('Info').t`Between ${GATEWAY_NAME_MIN} and ${GATEWAY_NAME_MAX} characters`,
            met: trimmed.length >= GATEWAY_NAME_MIN && trimmed.length <= GATEWAY_NAME_MAX,
        },
        {
            id: 'starts-with-letter',
            label: c('Info').t`Starts with a letter`,
            met: /^[A-Za-z]/.test(trimmed),
        },
        {
            id: 'allowed-characters',
            label: c('Info').t`Letters, digits, and dashes only`,
            met: trimmed.length > 0 && /^[A-Za-z0-9-]+$/.test(trimmed),
        },
        {
            id: 'no-spaces',
            label: c('Info').t`No spaces`,
            met: name.length > 0 && !/\s/.test(name),
        },
        {
            id: 'unique',
            label: c('Info').t`Unique name`,
            met:
                trimmed.length > 0 &&
                !otherGatewayNames.some((otherName) => otherName.toUpperCase() === trimmed.toUpperCase()),
        },
    ];
};

export const isGatewayNameValid = (rules: readonly GatewayNameRule[]) => rules.every(({ met }) => met);
