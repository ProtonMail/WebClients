import type { ReactNode } from 'react';
import { createContext, useContext } from 'react';

import type { CountryOptions } from '@proton/payments/core/countries';

import type { GatewayGroup, GatewayLocation, GatewayUser } from '../../../types/Gateway';

interface GatewaysChartViewContextValue {
    countryOptions: CountryOptions;
    /** Whether the viewer may see who can access gateways and act on them */
    canViewGateways: boolean;
    users: readonly GatewayUser[];
    groups: readonly GatewayGroup[];
    locations: readonly GatewayLocation[];
    /** How long provisioning a server usually takes, already translated */
    provisioningDuration: string;
    ownedCount: number;
    usedCount: number;
    gatewayNames: readonly string[];
}

const GatewaysChartViewContext = createContext<GatewaysChartViewContextValue | undefined>(undefined);

interface GatewaysChartViewProviderProps {
    value: GatewaysChartViewContextValue;
    children: ReactNode;
}

export const GatewaysChartViewProvider = ({ value, children }: GatewaysChartViewProviderProps) => (
    <GatewaysChartViewContext.Provider value={value}>{children}</GatewaysChartViewContext.Provider>
);

export const useGatewaysChartViewContext = () => {
    const value = useContext(GatewaysChartViewContext);
    if (!value) {
        throw new Error('useGatewaysChartViewContext must be used within a GatewaysChartViewProvider');
    }
    return value;
};
