import { useId, useState } from 'react';

import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import Radio from '@proton/components/components/input/Radio';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { MAIL_APP_NAME } from '@proton/shared/lib/constants';
import googleLogo from '@proton/styles/assets/img/import/providers/google-white.svg';
import clsx from '@proton/utils/clsx';

import FreeTrialBYOEAside from './FreeTrialBYOEAside';
import { FreeTrialModalLayout } from './FreeTrialModalLayout';
import { FreeTrialPill } from './FreeTrialPill';
import { BYOE_FREE_TRIAL_MONTHS } from './constants';

interface Props extends Omit<ModalProps, 'onSubmit'> {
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
            'free-trial-byoe-option border flex flex-nowrap items-start gap-3 p-4 rounded-xl cursor-pointer',
            checked && 'border-primary free-trial-byoe-option--selected'
        )}
        data-testid={dataTestId}
    >
        <span className="flex flex-column gap-1">
            <span className="flex flex-nowrap items-center gap-2">
                <span className="text-lg text-semibold">{title}</span>
                {badge && <FreeTrialPill>{badge}</FreeTrialPill>}
            </span>
            <span className="color-weak text-sm">{description}</span>
        </span>
    </Radio>
);

/** First step of the BYOE free trial: the user picks between importing their emails (trial) and connecting only. */
const FreeTrialBYOEModal = ({ onSubmit, submitDisabled, isLoading, ...rest }: Props) => {
    const [importEmails, setImportEmails] = useState(true);
    const titleId = useId();
    const mailPlusName = PLAN_NAMES[PLANS.MAIL];

    return (
        <FreeTrialModalLayout
            {...rest}
            data-testid="EasySwitch:FreeTrialBYOEModal"
            left={
                <>
                    <FreeTrialPill>{c('Label').t`Limited-time offer`}</FreeTrialPill>
                    <h1 id={titleId} className="text-break text-4xl text-wrap-balance text-center">
                        <strong>{c('Title').t`Bring your Gmail into ${MAIL_APP_NAME}`}</strong>
                    </h1>

                    <div className="flex flex-column gap-6 w-full">
                        <div className="flex flex-column gap-2 w-full" role="radiogroup" aria-labelledby={titleId}>
                            <Option
                                id="free-trial-byoe-import"
                                checked={importEmails}
                                onSelect={() => setImportEmails(true)}
                                title={c('Label').t`Connect and import`}
                                badge={c('Label').t`Free trial`}
                                description={c('Description').ngettext(
                                    msgid`Bring over your old emails and receive new ones. Unlocks ${BYOE_FREE_TRIAL_MONTHS} month of ${mailPlusName}, free.`,
                                    `Bring over your old emails and receive new ones. Unlocks ${BYOE_FREE_TRIAL_MONTHS} months of ${mailPlusName}, free.`,
                                    BYOE_FREE_TRIAL_MONTHS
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
                            >
                                <img src={googleLogo} alt="" width={14} height={14} />
                                <span className="text-semibold">{c('Action').t`Continue with Google`}</span>
                            </Button>
                            <div className="color-weak text-sm text-wrap-balance text-center">
                                {c('BYOE')
                                    .t`Duplicates from previous imports will be skipped. Undo or import older emails in Easy Switch settings.`}
                            </div>
                        </div>
                    </div>
                </>
            }
            right={<FreeTrialBYOEAside />}
        />
    );
};

export default FreeTrialBYOEModal;
