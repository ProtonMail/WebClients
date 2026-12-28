import { render, screen } from '@testing-library/react';

import { getBrowser, getOS, isIos, isSafari, isWebKit } from '@proton/shared/lib/helpers/browser';
import { CommonFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';

import { BrowserSupportNotice } from './BrowserSupportNotice';

vi.mock('@proton/shared/lib/helpers/browser', { spy: true });
vi.mock('@proton/unleash/useFlag');

const renderNotice = () => render(<BrowserSupportNotice />);

const mockDesktopSafari = () => {
    vi.mocked(getOS).mockReturnValue({ name: 'Mac OS', version: '12.2' });
    vi.mocked(getBrowser).mockReturnValue({ name: 'Safari', version: '15.3', major: '15' });
    vi.mocked(isSafari).mockReturnValue(true);
};

describe('BrowserSupportNotice', () => {
    beforeEach(() => {
        vi.mocked(isIos).mockReturnValue(false);
        vi.mocked(useFlag).mockImplementation((flag) => flag === CommonFeatureFlag.BrowserSupportNotices);
    });

    it('does not show a matching notice when the shared flag is off', () => {
        mockDesktopSafari();
        vi.mocked(useFlag).mockReturnValue(false);

        renderNotice();

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it.each([
        { name: 'Safari 14.0.0', version: '14.0.0', safari: true, showsNotice: true },
        { name: 'Safari 15.3.1', version: '15.3.1', safari: true, showsNotice: true },
        { name: 'Safari 13', version: '13.1', safari: true, showsNotice: false },
        { name: 'Safari 15.4.0', version: '15.4.0', safari: true, showsNotice: false },
        { name: 'Safari 15.10', version: '15.10', safari: true, showsNotice: false },
        { name: 'Safari with unknown version', version: undefined, safari: true, showsNotice: false },
        { name: 'Safari with malformed version', version: '15.invalid', safari: true, showsNotice: false },
        { name: 'desktop Chrome', version: '91.0.4472.114', safari: false, showsNotice: false },
        { name: 'desktop Firefox', version: '15.3', safari: false, showsNotice: false },
    ])('$name: notice shown = $showsNotice', ({ version, safari, showsNotice }) => {
        vi.mocked(getOS).mockReturnValue({ name: 'Mac OS', version: '12.2' });
        vi.mocked(getBrowser).mockReturnValue({
            name: safari ? 'Safari' : 'other',
            version,
            major: version?.split('.')[0],
        });
        vi.mocked(isSafari).mockReturnValue(safari);

        renderNotice();

        if (showsNotice) {
            expect(screen.getByRole('alert')).toHaveTextContent('Safari 15.4 or later. Update Safari or switch');
            expect(screen.getByRole('link', { name: 'Learn more' })).toHaveAttribute(
                'href',
                expect.stringContaining('/support/recommended-browsers')
            );
        } else {
            expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        }
    });

    it.each([
        { version: '14.8', showsNotice: true },
        { version: '15.3.1', showsNotice: true },
        { version: '15.4', showsNotice: false },
    ])('uses iOS $version rather than the browser version', ({ version, showsNotice }) => {
        vi.mocked(getOS).mockReturnValue({ name: 'iOS', version });
        vi.mocked(getBrowser).mockReturnValue({ name: 'Chrome', version: '100.0', major: '100' });
        vi.mocked(isSafari).mockReturnValue(false);
        vi.mocked(isWebKit).mockReturnValue(true);

        renderNotice();

        if (showsNotice) {
            expect(screen.getByRole('alert')).toHaveTextContent('iOS or iPadOS 15.4 or later. Update your device');
        } else {
            expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        }
    });

    it('does not use the browser app version when the iOS version is unknown', () => {
        vi.mocked(getOS).mockReturnValue({ name: 'iOS', version: '' });
        vi.mocked(getBrowser).mockReturnValue({ name: 'Mobile Safari', version: '15.3', major: '15' });
        vi.mocked(isWebKit).mockReturnValue(true);

        renderNotice();

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows the device advice on iPad Safari when it requests a desktop site', () => {
        mockDesktopSafari();
        vi.mocked(isIos).mockReturnValue(true);

        renderNotice();

        expect(screen.getByRole('alert')).toHaveTextContent('iOS or iPadOS 15.4 or later. Update your device');
    });

    it('does not warn an iOS browser that does not use WebKit', () => {
        vi.mocked(getOS).mockReturnValue({ name: 'iOS', version: '15.3' });
        vi.mocked(isWebKit).mockReturnValue(false);

        renderNotice();

        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
});
