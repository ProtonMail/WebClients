import { LinksKeysProvider } from './useLinksKeys';
import { LinksStateProvider } from './useLinksState';

export * from './interface';
export * from './link';

export function LinksProvider({ children }: { children: React.ReactNode }) {
    return (
        <LinksStateProvider>
            <LinksKeysProvider>{children}</LinksKeysProvider>
        </LinksStateProvider>
    );
}

export function PublicLinksProvider({ children }: { children: React.ReactNode }) {
    return (
        <LinksStateProvider>
            <LinksKeysProvider>{children}</LinksKeysProvider>
        </LinksStateProvider>
    );
}
