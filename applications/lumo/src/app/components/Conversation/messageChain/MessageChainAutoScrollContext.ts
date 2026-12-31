import { createContext } from 'react';

export const MessageChainAutoScrollContext = createContext<(() => void) | undefined>(undefined);
