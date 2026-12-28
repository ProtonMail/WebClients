import { createRef } from 'react';
import { MemoryRouter } from 'react-router-dom';

import { render, screen } from '@testing-library/react';

import { APPS, BRAND_NAME, MAIL_APP_NAME } from '@proton/shared/lib/constants';
import { getPrivacyPolicyURL } from '@proton/shared/lib/helpers/url';

import { getLocaleTermsURL } from '../../../helper';
import { SignupFooter } from './SignupFooter';
import { SignupHeader } from './SignupHeader';
import { SignupLayout } from './SignupLayout';
import { SignupMain } from './SignupMain';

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

    it('shows the logo of the given app', () => {
        render(
            <MemoryRouter>
                <SignupHeader app={APPS.PROTONMAIL} />
            </MemoryRouter>
        );

        expect(screen.getByRole('img', { name: MAIL_APP_NAME })).toBeInTheDocument();
    });

    it('falls back to the Proton logo when no app is given', () => {
        render(
            <MemoryRouter>
                <SignupHeader />
            </MemoryRouter>
        );

        expect(screen.getByRole('img', { name: BRAND_NAME })).toBeInTheDocument();
        expect(screen.queryByRole('img', { name: MAIL_APP_NAME })).not.toBeInTheDocument();
    });

    it('forwards the ref to the header element', () => {
        const ref = createRef<HTMLElement>();
        render(
            <MemoryRouter>
                <SignupHeader app={APPS.PROTONDRIVE} ref={ref} />
            </MemoryRouter>
        );

        expect(ref.current).toBe(screen.getByRole('banner'));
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

    it('links the generic privacy policy and terms when no app is given', () => {
        render(<SignupFooter />);

        expect(screen.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', getPrivacyPolicyURL());
        expect(screen.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', getLocaleTermsURL(undefined));
    });
});

describe('SignupMain', () => {
    it('uses the standard width by default', () => {
        render(<SignupMain>content</SignupMain>);

        const main = screen.getByRole('main');
        expect(main.style.getPropertyValue('--max-w-custom')).toBe('29rem');
        expect(main).toHaveClass('max-w-custom');
    });

    it('applies the width and class names given by the flow', () => {
        render(
            <SignupMain maxWidth="28rem" className="z-1">
                content
            </SignupMain>
        );

        const main = screen.getByRole('main');
        expect(main.style.getPropertyValue('--max-w-custom')).toBe('28rem');
        expect(main).toHaveClass('z-1', 'max-w-custom');
    });
});
