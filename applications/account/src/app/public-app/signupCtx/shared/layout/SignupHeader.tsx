import { Link } from 'react-router-dom';

import { c } from 'ttag';

import Logo from '@proton/components/components/logo/Logo';
import type { APP_NAMES } from '@proton/shared/lib/constants';

interface SignupHeaderProps {
    app: APP_NAMES;
    /** When set, the header shows the "Already have an account? Sign in" link to this path */
    signInHref?: string;
}

export const SignupHeader = ({ app, signInHref }: SignupHeaderProps) => {
    const signIn = signInHref && (
        <Link key="signin" className="link link-focus text-nowrap" to={signInHref}>
            {c('Link').t`Sign in`}
        </Link>
    );

    return (
        <header
            className="flex justify-center items-center gap-4 py-4 px-4 md:px-8 max-w-custom md:h-custom justify-space-between mx-auto"
            style={{ '--max-w-custom': '90rem', '--md-h-custom': '4.4rem' }}
        >
            <Logo appName={app} />
            {signIn && <div>{c('Go to sign in').jt`Already have an account? ${signIn}`}</div>}
        </header>
    );
};
