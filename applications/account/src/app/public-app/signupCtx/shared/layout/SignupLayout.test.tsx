import { MemoryRouter } from 'react-router-dom';

import { render, screen } from '@testing-library/react';

import { APPS } from '@proton/shared/lib/constants';
import { getPrivacyPolicyURL } from '@proton/shared/lib/helpers/url';

import { getLocaleTermsURL } from '../../../helper';
import { SignupFooter } from './SignupFooter';
import { SignupHeader } from './SignupHeader';
import { SignupLayout } from './SignupLayout';

vi.mock('../../../layout/LanguageSelect', () => ({ default: () => null }));
vi.mock('../../../signup/SignupSupportDropdown', () => ({ default: () => null }));

describe('SignupLayout', () => {
    it('applies the product class names next to the structural ones', () => {
        render(
            <SignupLayout className="my-product-signup">
                <span>content</span>
            </SignupLayout>
        );

        const root = screen.getByText('content').parentElement?.parentElement;
        expect(root).toHaveClass('my-product-signup', 'overflow-auto');
    });
});

describe('SignupHeader', () => {
    it('shows the sign in link only when signInHref is set', () => {
        const { rerender } = render(
            <MemoryRouter>
                <SignupHeader app={APPS.PROTONMAIL} />
            </MemoryRouter>
        );
        expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();

        rerender(
            <MemoryRouter>
                <SignupHeader app={APPS.PROTONMAIL} signInHref="/mail/signin" />
            </MemoryRouter>
        );
        expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/mail/signin');
    });
});

describe('SignupFooter', () => {
    it('links the privacy policy and terms of the given app', () => {
        render(<SignupFooter app={APPS.PROTONPASS} />);

        expect(screen.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute(
            'href',
            getPrivacyPolicyURL(APPS.PROTONPASS)
        );
        expect(screen.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', getLocaleTermsURL(APPS.PROTONPASS));
    });
});
