import { act, render, screen } from '@testing-library/react';

import { APPS } from '@proton/shared/lib/constants';

import NgcThemeProvider, { useIsNgc, useSetNgc } from './NgcThemeProvider';

const cookies = vi.hoisted(() => ({ store: {} as Record<string, string | undefined> }));

vi.mock('@proton/shared/lib/helpers/cookies', () => ({
    getCookie: (name: string) => cookies.store[name],
    setCookie: ({ cookieName, cookieValue }: { cookieName: string; cookieValue: string | undefined }) => {
        cookies.store[cookieName] = cookieValue || undefined;
    },
}));

vi.mock('./ThemeProvider', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

let setNgc: ReturnType<typeof useSetNgc>;

const Probe = () => {
    const isNgc = useIsNgc();
    setNgc = useSetNgc();
    return <span data-testid="probe">{String(isNgc)}</span>;
};

const renderProvider = (appName: Parameters<typeof NgcThemeProvider>[0]['appName']) =>
    render(
        <NgcThemeProvider appName={appName}>
            <Probe />
        </NgcThemeProvider>
    );

describe('NgcThemeProvider', () => {
    beforeEach(() => {
        cookies.store = {};
        window.history.pushState({}, '', '/');
        document.documentElement.removeAttribute('data-ngc');
    });

    it('is off without a remembered state', () => {
        renderProvider(APPS.PROTONMAIL);

        expect(screen.getByTestId('probe')).toHaveTextContent('false');
        expect(document.documentElement).not.toHaveAttribute('data-ngc');
    });

    it('starts from the remembered state of the app, from the first render', () => {
        cookies.store.NgcUplift = APPS.PROTONMAIL;

        renderProvider(APPS.PROTONMAIL);

        expect(screen.getByTestId('probe')).toHaveTextContent('true');
        expect(document.documentElement).toHaveAttribute('data-ngc');
    });

    it('ignores the remembered state of another app', () => {
        cookies.store.NgcUplift = APPS.PROTONDRIVE;

        renderProvider(APPS.PROTONMAIL);

        expect(screen.getByTestId('probe')).toHaveTextContent('false');
    });

    it('uses the parent app of the settings in Account', () => {
        cookies.store.NgcUplift = APPS.PROTONCALENDAR;

        window.history.pushState({}, '', '/mail/general');
        const { unmount } = renderProvider(APPS.PROTONACCOUNT);
        expect(screen.getByTestId('probe')).toHaveTextContent('false');
        unmount();

        window.history.pushState({}, '', '/calendar/general');
        renderProvider(APPS.PROTONACCOUNT);
        expect(screen.getByTestId('probe')).toHaveTextContent('true');
    });

    it('is off in the apps without the uplift, whatever is remembered', () => {
        cookies.store.NgcUplift = APPS.PROTONMAIL;

        renderProvider(APPS.PROTONPASS);

        expect(screen.getByTestId('probe')).toHaveTextContent('false');
    });

    it('sets the actual state once the flags are known, and remembers it', () => {
        renderProvider(APPS.PROTONMAIL);

        act(() => setNgc({ isNgc: true, app: APPS.PROTONMAIL }));
        expect(screen.getByTestId('probe')).toHaveTextContent('true');
        expect(document.documentElement).toHaveAttribute('data-ngc');
        expect(cookies.store.NgcUplift).toBe(APPS.PROTONMAIL);

        act(() => setNgc({ isNgc: false, app: APPS.PROTONMAIL }));
        expect(screen.getByTestId('probe')).toHaveTextContent('false');
        expect(document.documentElement).not.toHaveAttribute('data-ngc');
        expect(cookies.store.NgcUplift).toBeUndefined();
    });

    it('does not remember anything outside of the apps of the uplift', () => {
        renderProvider(APPS.PROTONACCOUNT);

        act(() => setNgc({ isNgc: false, app: undefined }));

        expect(cookies.store.NgcUplift).toBeUndefined();
    });

    it('removes the attribute when it unmounts', () => {
        cookies.store.NgcUplift = APPS.PROTONMAIL;
        const { unmount } = renderProvider(APPS.PROTONMAIL);
        expect(document.documentElement).toHaveAttribute('data-ngc');

        unmount();

        expect(document.documentElement).not.toHaveAttribute('data-ngc');
    });
});
