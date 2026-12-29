import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';

import { render, screen } from '@testing-library/react';

import { APPS, BRAND_NAME, MAIL_APP_NAME } from '@proton/shared/lib/constants';
import { getPrivacyPolicyURL } from '@proton/shared/lib/helpers/url';

import { SignupAccountDetailsStep } from './SignupAccountDetailsStep';

vi.mock('../../context/SignupContext', () => ({ useSignup: () => ({ loginUrl: '/mail/signin' }) }));
vi.mock('../../../layout/LanguageSelect', () => ({ default: () => null }));
vi.mock('../../../signup/SignupSupportDropdown', () => ({ default: () => null }));

const TestLayout = ({ children }: { children: ReactNode }) => <div data-testid="flow-layout">{children}</div>;

const renderStep = (props: Partial<Parameters<typeof SignupAccountDetailsStep>[0]> = {}) =>
    render(
        <MemoryRouter>
            <SignupAccountDetailsStep layout={TestLayout} minHeight="calc(100vh - 8rem)" {...props}>
                <span>account form</span>
            </SignupAccountDetailsStep>
        </MemoryRouter>
    );

describe('SignupAccountDetailsStep', () => {
    it('renders the form in the main area of the flow layout', () => {
        renderStep();

        expect(screen.getByTestId('flow-layout')).toContainElement(screen.getByRole('main'));
        expect(screen.getByRole('main')).toContainElement(screen.getByText('account form'));
    });

    it('links the header sign in to the login url of the signup', () => {
        renderStep();

        expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/mail/signin');
    });

    it('shows the aside next to the form only when the flow gives one', () => {
        const { unmount } = renderStep({ aside: <span>pricing card</span> });
        expect(screen.getByText('pricing card')).toBeInTheDocument();
        expect(screen.getByText('pricing card').closest('main')).toBeNull();
        unmount();

        renderStep();
        expect(screen.queryByText('pricing card')).not.toBeInTheDocument();
    });

    it('gives the content the minimum height of the flow', () => {
        renderStep({ minHeight: 'calc(100vh - 4.25rem - 4rem)' });

        const centred = screen.getByRole('main').closest('.min-h-custom') as HTMLElement;
        expect(centred.style.getPropertyValue('--min-h-custom')).toBe('calc(100vh - 4.25rem - 4rem)');
    });

    it('uses the product in the header logo and the footer links, or the generic ones without one', () => {
        const { unmount } = renderStep({ app: APPS.PROTONMAIL });
        expect(screen.getByRole('img', { name: MAIL_APP_NAME })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute(
            'href',
            getPrivacyPolicyURL(APPS.PROTONMAIL)
        );
        unmount();

        renderStep();
        expect(screen.getByRole('img', { name: BRAND_NAME })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', getPrivacyPolicyURL());
    });
});
