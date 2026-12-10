import type { ReactNode } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import clsx from '@proton/utils/clsx';

import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import { LUMO_UPGRADE_TRIGGER_CLASS } from '../../constants';
import {
    ApiCodeIllustration,
    LumoCodeTerminalIllustration,
    UltraPlanIllustration,
} from './CodeOnboardingIllustrations';
import type { CodeOnboardingStep } from './codeOnboardingSteps';

import './CodeOnboardingModal.scss';

interface StepCopy {
    title: string;
    description: string;
}

const getStepCopy = (step: CodeOnboardingStep): StepCopy => {
    const lumoCode = `${LUMO_SHORT_APP_NAME} Code`;
    switch (step) {
        case 'lumo-code':
            return {
                title: c('collider_2025: Title').t`Build with ${lumoCode}`,
                description: c('collider_2025: Description')
                    .t`Meet ${lumoCode}, our open-source coding agent. Build features, fix bugs, and review changes, without your code being used to train AI.`,
            };
        case 'api':
            return {
                title: c('collider_2025: Title').t`Connect to the ${LUMO_SHORT_APP_NAME} API`,
                description: c('collider_2025: Description')
                    .t`Use the ${LUMO_SHORT_APP_NAME} API with compatible tools, automate tasks, or build something of your own. Your requests are never used to train models.`,
            };
        case 'ultra':
            return {
                title: c('collider_2025: Title').t`Do more with new ${LUMO_SHORT_APP_NAME} plans`,
                // translator: Basic, Plus and Ultra are the names of the Lumo plans; keep them as they are.
                description: c('collider_2025: Description')
                    .t`Basic for everyday chats. Plus for getting more done. Ultra for coding and building, with API access included.`,
            };
    }
};

const getIllustration = (step: CodeOnboardingStep): ReactNode => {
    switch (step) {
        case 'lumo-code':
            return <LumoCodeTerminalIllustration />;
        case 'api':
            return <ApiCodeIllustration />;
        case 'ultra':
            return <UltraPlanIllustration />;
    }
};

interface StepDotsProps {
    count: number;
    current: number;
}

const StepDots = ({ count, current }: StepDotsProps) => {
    const stepNumber = current + 1;
    return (
        <div className="flex flex-nowrap items-center gap-1.5">
            {Array.from({ length: count }, (_, index) => {
                return (
                    <span
                        key={index}
                        className={clsx(
                            'code-onboarding-dot radius-full shrink-0',
                            index === current
                                ? 'code-onboarding-dot--active lumo-bg-control-brand-fill'
                                : 'lumo-bg-control-fill-mid'
                        )}
                        aria-hidden="true"
                    />
                );
            })}
            <span className="sr-only">
                {
                    // translator: Progress of the Lumo Code tour, e.g. "Step 2 of 3".
                    c('collider_2025: Info').t`Step ${stepNumber} of ${count}`
                }
            </span>
        </div>
    );
};

interface CodeOnboardingModalProps extends ModalProps {
    steps: CodeOnboardingStep[];
    stepIndex: number;
    onNext: () => void;
    onInstallLumoCode: () => void;
    onGotIt: () => void;
    onSeePlans: () => void;
}

export const CodeOnboardingModal = ({
    steps,
    stepIndex,
    onNext,
    onInstallLumoCode,
    onGotIt,
    onSeePlans,
    ...modalProps
}: CodeOnboardingModalProps) => {
    const step = steps[stepIndex];
    const isLastStep = stepIndex === steps.length - 1;
    const { title, description } = getStepCopy(step);
    const titleId = 'code-onboarding-title';

    const renderButtons = () => {
        if (step === 'ultra') {
            return (
                <>
                    <Button shape="outline" color="weak" className="code-onboarding-secondary" onClick={onGotIt}>
                        {c('collider_2025: Action').t`Got it`}
                    </Button>
                    <Button color="norm" className={LUMO_UPGRADE_TRIGGER_CLASS} onClick={onSeePlans}>
                        {c('collider_2025: Action').t`See plans`}
                    </Button>
                </>
            );
        }
        // Without the Ultra step (people who already have Lumo Code, organizations), the API step ends the tour.
        const primary = isLastStep ? (
            <Button color="norm" onClick={onGotIt}>
                {c('collider_2025: Action').t`Got it`}
            </Button>
        ) : (
            <Button color="norm" onClick={onNext}>
                {c('collider_2025: Action').t`Next`}
            </Button>
        );
        if (step === 'lumo-code') {
            return (
                <>
                    <Button
                        shape="outline"
                        color="weak"
                        className="code-onboarding-secondary"
                        onClick={onInstallLumoCode}
                    >
                        {c('collider_2025: Action').t`Install ${LUMO_SHORT_APP_NAME} Code`}
                    </Button>
                    {primary}
                </>
            );
        }
        return primary;
    };

    return (
        <ModalTwo {...modalProps} className="code-onboarding" aria-labelledby={titleId}>
            {/* flex-auto, not flex-1: on narrow windows the dialog has no set height, and a 0 basis collapses it. */}
            {/* Two columns need the full 840px dialog, so they start at lg; narrower windows get the text column only. */}
            <div className="flex flex-column lg:flex-row flex-nowrap flex-auto overflow-auto">
                <div
                    className="flex flex-column flex-nowrap justify-space-between gap-8 shrink-0 px-6 pt-8 pb-6 sm:px-10 sm:pt-10 sm:pb-8 lg:w-custom"
                    style={{ '--lg-w-custom': '27.5rem' }}
                >
                    <div className="flex flex-column flex-nowrap gap-6">
                        <StepDots count={steps.length} current={stepIndex} />
                        <div className="flex flex-column flex-nowrap gap-3">
                            <h2 id={titleId} className="code-onboarding-title lumo-headline-small lumo-color-glyph m-0">
                                {title}
                            </h2>
                            <p className="m-0 lumo-body-large lumo-color-glyph-mid">{description}</p>
                        </div>
                    </div>
                    <div className="code-onboarding-footer flex flex-wrap items-center justify-end gap-2">
                        {renderButtons()}
                    </div>
                </div>
                <div className="code-onboarding-illustration lumo-bg-control-fill hidden lg:flex flex-1 min-w-0 flex-column flex-nowrap items-center justify-center px-5 py-8 overflow-hidden">
                    {getIllustration(step)}
                </div>
            </div>
            <Button
                icon
                shape="ghost"
                className="code-onboarding-close absolute"
                onClick={modalProps.onClose}
                title={c('collider_2025: Action').t`Close`}
            >
                <LumoIcon name="X" size={20} strokeWidth={1.4} aria-hidden />
            </Button>
        </ModalTwo>
    );
};
