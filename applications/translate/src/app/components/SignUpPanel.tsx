import type { ReactNode } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';

import type { SignUpFeature } from '../hooks/useGuestPlanChoice';
import { getSignUpMessage } from '../hooks/useGuestPlanChoice';
import { useAccount } from '../providers/AccountProvider';
import { DropPanel } from './DropPanel';

interface Props {
    feature: SignUpFeature;
    title: string;
    icon: ReactNode;
    /** Opens the plans, the free account among them, in a dialog. */
    onShowPlans: () => void;
}

/**
 * In place of a mode a visitor can't use yet: what it needs, and a button for the plans. The plans open in a dialog,
 * so the page keeps to its message.
 */
export const SignUpPanel = ({ feature, title, icon, onShowPlans }: Props) => {
    const { signIn } = useAccount();
    return (
        <DropPanel icon={icon} title={title} description={getSignUpMessage(feature)}>
            <Button color="norm" onClick={onShowPlans}>
                {c('Action').t`Get a free account`}
            </Button>
            <p className="m-0 lumo-body-small lumo-color-glyph-mid">
                {c('Info').t`Already have an account?`}{' '}
                <InlineLinkButton onClick={() => signIn()}>{c('Action').t`Sign in`}</InlineLinkButton>
            </p>
        </DropPanel>
    );
};
