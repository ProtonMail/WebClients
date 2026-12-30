import type { FC } from 'react';
import { useSelector } from 'react-redux';

import { c } from 'ttag';

import { Banner } from '@proton/atoms/Banner/Banner';
import { Button } from '@proton/atoms/Button/Button';
import { Prompt } from '@proton/atoms/Prompt/Prompt';

import { selectPassPlan } from '../../../store/selectors/user';
import { UserPassPlan } from '../../../types/api/plan';

type Props = {
    open: boolean;
    promptText: string;
    onClose: () => void;
};

export const AccessLimitPrompt: FC<Props> = ({ open, promptText, onClose }) => {
    const plan = useSelector(selectPassPlan);
    const b2b = plan === UserPassPlan.BUSINESS;

    return (
        <Prompt
            buttons={
                <Button pill onClick={onClose} className="w-full" shape="solid" color="weak">
                    {c('Action').t`OK`}
                </Button>
            }
            className="text-left"
            onClose={onClose}
            open={open}
            title={c('Title').t`Member limit`}
            enableCloseWhenClickOutside
        >
            <Banner className="mb-4 text-sm" variant="danger">
                {b2b ? (
                    <>
                        {c('Error').t`Cannot send invitations at the moment`}{' '}
                        {c('Warning').t`Please contact us to investigate the issue`}
                    </>
                ) : (
                    promptText
                )}
            </Banner>
        </Prompt>
    );
};
