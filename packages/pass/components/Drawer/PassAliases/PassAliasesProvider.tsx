import { createContext, useContext } from 'react';

import { usePassAliasesSetup } from './usePassAliasesProviderSetup';

const PassAliasesContext = createContext<ReturnType<typeof usePassAliasesSetup> | undefined>(undefined);

type PassAliasesProviderProps = {
    children: React.ReactNode;
    onAliasCreated?: () => void;
};

export const PassAliasesProvider = ({ children, onAliasCreated }: PassAliasesProviderProps) => {
    const passAliasesSetup = usePassAliasesSetup({ onAliasCreated });

    return <PassAliasesContext.Provider value={passAliasesSetup}>{children}</PassAliasesContext.Provider>;
};

/**
 * Expose method calling the PassBridge API
 */
export const usePassAliasesContext = () => {
    const context = useContext(PassAliasesContext);

    if (context === undefined) {
        throw new Error('usePassAliases must be used within a PassAliasesProvider');
    }

    return context;
};
