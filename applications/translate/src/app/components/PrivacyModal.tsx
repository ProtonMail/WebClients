import type { ReactNode } from 'react';
import { useId } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import { BRAND_NAME, TRANSLATE_APP_NAME } from '@proton/shared/lib/constants';

import { IconGavel, IconListX, IconShieldCheck, IconSparkleSlash, IconX } from './icons';

import './OnboardingModal.scss';

interface Point {
    key: string;
    icon: ReactNode;
    title: string;
    description: string;
}

const getPoints = (): Point[] => [
    {
        key: 'retention',
        icon: <IconListX size={4} />,
        title: c('Privacy').t`No logs or data retention`,
        description: c('Privacy')
            .t`We don't log your activity or keep your text, files and images after they're translated.`,
    },
    {
        key: 'training',
        icon: <IconSparkleSlash size={4} />,
        title: c('Privacy').t`No AI training`,
        description: c('Privacy').t`Nothing you translate is used to train AI models.`,
    },
    {
        key: 'laws',
        icon: <IconGavel size={4} />,
        title: c('Privacy').t`Protected by Swiss privacy laws`,
        description: c('Privacy')
            .t`${BRAND_NAME} is based in Switzerland and protected by some of the world's strongest privacy laws.`,
    },
];

interface Props {
    open: boolean;
    onClose: () => void;
}

export const PrivacyModal = ({ open, onClose }: Props) => {
    const titleId = useId();

    return (
        <ModalTwo
            open={open}
            onClose={onClose}
            className="translate-onboarding"
            rootClassName="translate-onboarding-root"
            aria-labelledby={titleId}
        >
            <div className="translate-onboarding__hero relative flex shrink-0 justify-center">
                <Button
                    icon
                    shape="ghost"
                    className="translate-onboarding__close absolute top-0 right-0 m-2"
                    onClick={onClose}
                    aria-label={c('Action').t`Close`}
                >
                    <IconX />
                </Button>
                <span className="flex lumo-color-glyph-brand-text">
                    <IconShieldCheck size={12} />
                </span>
            </div>
            <div className="flex flex-column flex-nowrap gap-5 px-5 pb-5">
                <div className="flex flex-column flex-nowrap gap-2 text-center">
                    <h2 id={titleId} className="translate-onboarding__title m-0 lumo-color-glyph">
                        {c('Title').t`Private by default`}
                    </h2>
                    <p className="m-0 lumo-body-medium lumo-color-glyph-mid">
                        {c('Privacy')
                            .t`${TRANSLATE_APP_NAME} is the world's first translation service that's private by design.`}
                    </p>
                </div>
                <ul className="unstyled m-0 flex flex-column flex-nowrap gap-3">
                    {getPoints().map((point) => (
                        <li key={point.key} className="flex flex-nowrap items-start gap-3">
                            <span className="translate-onboarding__icon flex shrink-0 items-center justify-center rounded-lg lumo-color-glyph-brand-text">
                                {point.icon}
                            </span>
                            <span className="flex flex-column flex-nowrap flex-1 gap-0.5">
                                <span className="lumo-title-small lumo-color-glyph">{point.title}</span>
                                <span className="lumo-body-small lumo-color-glyph-mid">{point.description}</span>
                            </span>
                        </li>
                    ))}
                </ul>
                <Button color="norm" fullWidth onClick={onClose}>
                    {c('Action').t`Got it`}
                </Button>
            </div>
        </ModalTwo>
    );
};
