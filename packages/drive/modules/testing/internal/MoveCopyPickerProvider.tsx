import type { ReactNode } from 'react';

import { FlagContext, FlagProvider } from '@unleash/proxy-client-react';

/** Offline flag provider for the two modal implementations, shared by browser tests and stories. */
export const MoveCopyPickerProvider = ({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) => (
    <FlagProvider startClient={false}>
        <FlagContext.Consumer>
            {(context) =>
                context && (
                    <FlagContext.Provider
                        value={{ ...context, isEnabled: (name) => name === 'DriveWebMoveCopyModal' && enabled }}
                    >
                        {children}
                    </FlagContext.Provider>
                )
            }
        </FlagContext.Consumer>
    </FlagProvider>
);
