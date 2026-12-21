import { useContext, useState } from 'react';

import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import Radio from '@proton/components/components/input/Radio';
import { ModalContext } from '@proton/components/components/modalTwo/Modal';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { MAIL_APP_NAME } from '@proton/shared/lib/constants';
import googleLogo from '@proton/styles/assets/img/import/providers/google-white.svg';
import clsx from '@proton/utils/clsx';

import { FreeTrialPill } from './FreeTrialPill';
import { BYOE_FREE_TRIAL_DAYS } from './constants';

interface Props {
    onSubmit: (importEmails: boolean) => void;
    submitDisabled?: boolean;
    isLoading: boolean;
}

interface OptionProps {
    id: string;
    checked: boolean;
    onSelect: () => void;
    title: string;
    description: string;
    badge?: string;
    'data-testid': string;
}

const Option = ({ id, checked, onSelect, title, description, badge, 'data-testid': dataTestId }: OptionProps) => (
    <Radio
        id={id}
        name="free-trial-byoe-mode"
        checked={checked}
        onChange={onSelect}
        className={clsx(
            'free-trial-byoe-option grid gap-x-3 border rounded-xl items-start cursor-pointer px-4 pb-4',
            badge ? 'free-trial-byoe-option--with-badge' : 'pt-4',
            checked && 'border-primary free-trial-byoe-option--selected'
        )}
        data-testid={dataTestId}
    >
        {badge && <span className="free-trial-byoe-option-badge bg-primary px-4 py-1 text-sm text-bold">{badge}</span>}
        <span className="free-trial-byoe-option-copy flex flex-column gap-1 min-w-0">
            <span className="text-lg text-semibold">{title}</span>
            <span className="color-weak text-sm">{description}</span>
        </span>
    </Radio>
);

/** Content of the import step: the user picks between importing their emails (trial) and connecting only. */
export const FreeTrialImportStep = ({ onSubmit, submitDisabled, isLoading }: Props) => {
    const [importEmails, setImportEmails] = useState(true);
    const { id: titleId } = useContext(ModalContext);
    const mailPlusName = PLAN_NAMES[PLANS.MAIL];

    return (
        <>
            <FreeTrialPill>{c('Label').t`Limited-time offer`}</FreeTrialPill>
            <div className="flex flex-column gap-6 w-full">
                <h1 id={titleId} className="text-break text-4xl lh130 text-bold text-center">
                    {c('Title').t`Bring your Gmail into ${MAIL_APP_NAME}`}
                </h1>
                <div className="flex flex-column gap-2 w-full" role="radiogroup" aria-labelledby={titleId}>
                    <Option
                        id="free-trial-byoe-import"
                        checked={importEmails}
                        onSelect={() => setImportEmails(true)}
                        title={c('Label').t`Connect and import`}
                        badge={c('Label').t`Unlocks free trial`}
                        description={c('Description').ngettext(
                            msgid`Bring over your old emails and receive new ones. Unlocks ${BYOE_FREE_TRIAL_DAYS} day of ${mailPlusName}, free.`,
                            `Bring over your old emails and receive new ones. Unlocks ${BYOE_FREE_TRIAL_DAYS} days of ${mailPlusName}, free.`,
                            BYOE_FREE_TRIAL_DAYS
                        )}
                        data-testid="FreeTrialBYOEModal:import"
                    />
                    <Option
                        id="free-trial-byoe-connect-only"
                        checked={!importEmails}
                        onSelect={() => setImportEmails(false)}
                        title={c('Label').t`Connect only`}
                        description={c('Description')
                            .t`Receive new Gmail messages in ${MAIL_APP_NAME}. Your old emails stay in Gmail.`}
                        data-testid="FreeTrialBYOEModal:connectOnly"
                    />
                </div>

                <div className="flex flex-column gap-3 w-full">
                    <Button
                        color="norm"
                        fullWidth
                        className="flex items-center justify-center gap-2"
                        loading={isLoading}
                        disabled={isLoading || submitDisabled}
                        onClick={() => onSubmit(importEmails)}
                        data-testid="FreeTrialBYOEModal:continue"
                    >
                        <img src={googleLogo} alt="" width={14} height={14} />
                        <span className="text-semibold">{c('Action').t`Continue with Google`}</span>
                    </Button>
                    <div id={`${titleId}-description`} className="color-weak text-sm text-wrap-balance text-center">
                        {c('BYOE')
                            .t`Duplicates from previous imports will be skipped. Undo or import older emails in Easy Switch settings.`}
                    </div>
                </div>
            </div>
        </>
    );
};
