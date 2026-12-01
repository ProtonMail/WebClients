import type { ReactNode } from 'react';
import { createContext, useContext } from 'react';

import type { CountryOptions } from '@proton/payments/core/countries';

interface GatewaysChartViewContextValue {
    countryOptions: CountryOptions;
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
