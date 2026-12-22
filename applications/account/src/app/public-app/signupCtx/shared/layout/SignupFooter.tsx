import { c } from 'ttag';

import { Href } from '@proton/atoms/Href/Href';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { getPrivacyPolicyURL } from '@proton/shared/lib/helpers/url';
import { locales } from '@proton/shared/lib/i18n/locales';

import { getLocaleTermsURL } from '../../../helper';
import LanguageSelect from '../../../layout/LanguageSelect';
import SignupSupportDropdown from '../../../signup/SignupSupportDropdown';

export const SignupFooter = ({ app }: { app?: APP_NAMES }) => {
    return (
        <footer
            className="flex justify-center items-center p-4 gap-8"
            style={{
                '--link-norm': 'var(--text-weak)',
                '--primary': 'var(--text-weak)',
                '--interaction-norm-major-1': 'var(--text-weak)',
            }}
        >
            <Href
                key="privacy"
                className="signup-link link-focus text-no-decoration"
                href={getPrivacyPolicyURL(app)}
            >{c('Link').t`Privacy policy`}</Href>
            <Href key="terms" className="signup-link link-focus text-no-decoration" href={getLocaleTermsURL(app)}>
                {c('Link').t`Terms`}
            </Href>
            <SignupSupportDropdown />
            <LanguageSelect locales={locales} globe={true} />
        </footer>
    );
};
