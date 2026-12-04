import { c } from 'ttag';

import { BRAND_NAME } from '@proton/shared/lib/constants';

import accountIllustration from '../assets/account-illustration.svg';
import PublicFooter from '../components/PublicFooter';
import PublicLayout from '../components/PublicLayout';

/** The identity provider tab of a re-auth whose result no tab took: only the tab that asked can use it. */
const ExternalSSOReauthUndelivered = () => {
    return (
        <main className="main-area h-full">
            <PublicLayout
                className="h-full"
                img={<img src={accountIllustration} alt="" />}
                header={c('sso').t`Verification didn't finish`}
                main={
                    <>
                        <p className="text-center">{c('sso')
                            .t`Your organization's sign-in couldn't be sent back to the ${BRAND_NAME} window that asked for it. Go back to that window and try again.`}</p>
                        <p className="text-center">{c('sso').t`If you closed it, start again from the app.`}</p>
                        <p className="text-center">{c('Info').t`You can safely close this tab.`}</p>
                    </>
                }
                below={<PublicFooter />}
            />
        </main>
    );
};

export default ExternalSSOReauthUndelivered;
