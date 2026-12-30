import { fireEvent, render, screen } from '@testing-library/react';

import useInboxDesktopVersion from '@proton/components/containers/desktop/useInboxDesktopVersion';
import * as browser from '@proton/shared/lib/helpers/browser';

import { InboxDesktopSettingsSection } from './InboxDesktopSettingsSection';

vi.mock('@proton/components/containers/desktop/useInboxDesktopVersion', () => ({ default: vi.fn() }));

const debUrl = 'https://example.com/mail.deb';
const rpmUrl = 'https://example.com/mail.rpm';
const debLabel = '.deb for Debian / Ubuntu';
const rpmLabel = '.rpm for Fedora / Red Hat';

const mockRelease = (loading: boolean) => {
    vi.mocked(useInboxDesktopVersion, { partial: true, deep: true }).mockReturnValue({
        loading,
        windowsApp: { Version: '', File: [{ Url: 'https://example.com/mail.exe' }] },
        macosApp: { Version: '', File: [{ Url: 'https://example.com/mail.dmg' }] },
        linuxApp: {
            Version: loading ? '' : '1.0.0',
            File: loading
                ? [{ Url: 'https://example.com/placeholder.deb' }, { Url: 'https://example.com/placeholder.rpm' }]
                : [{ Url: debUrl }, { Url: rpmUrl }],
        },
    });
};

describe('InboxDesktopSettingsSection Linux download', () => {
    beforeEach(() => {
        vi.spyOn(window, 'open').mockReturnValue(null);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each([
        { os: 'Fedora or Red Hat', isFedora: true, label: rpmLabel, url: rpmUrl },
        { os: 'Debian, Ubuntu or an unknown OS', isFedora: false, label: debLabel, url: debUrl },
    ])('selects and downloads the matching package on $os after loading', ({ isFedora, label, url }) => {
        vi.spyOn(browser, 'isFedoraOrRedHatBased').mockReturnValue(isFedora);
        mockRelease(true);
        const { rerender } = render(<InboxDesktopSettingsSection />);
        expect(screen.getByRole('button', { name: 'Download' })).toBeDisabled();

        mockRelease(false);
        rerender(<InboxDesktopSettingsSection />);
        expect(screen.getByRole('button', { name: label })).toBeEnabled();
        fireEvent.click(screen.getByRole('button', { name: 'Download' }));
        expect(window.open).toHaveBeenCalledWith(url, '_self');
    });

    it.each([
        { isFedora: true, initial: rpmLabel, selected: debLabel, url: debUrl },
        { isFedora: false, initial: debLabel, selected: rpmLabel, url: rpmUrl },
    ])('keeps a manual selection of $selected across rerenders', ({ isFedora, initial, selected, url }) => {
        vi.spyOn(browser, 'isFedoraOrRedHatBased').mockReturnValue(isFedora);
        mockRelease(false);
        const { rerender } = render(<InboxDesktopSettingsSection />);
        const dropdown = screen.getByRole('button', { name: initial });
        fireEvent.click(dropdown);
        fireEvent.click(screen.getByText(selected));

        rerender(<InboxDesktopSettingsSection />);
        expect(dropdown).toHaveAccessibleName(selected);
        fireEvent.click(screen.getByRole('button', { name: 'Download' }));
        expect(window.open).toHaveBeenCalledWith(url, '_self');
    });
});
