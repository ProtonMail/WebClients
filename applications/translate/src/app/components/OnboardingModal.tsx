import type { ReactNode } from 'react';
import { useId } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import { getWelcomeToText } from '@proton/shared/lib/apps/text';
import { APPS, TRANSLATE_APP_NAME } from '@proton/shared/lib/constants';
import { getStaticURL, getTermsURL } from '@proton/shared/lib/helpers/url';

import translateMark from '../assets/translate-mark.webp';
import { IconFile, IconLock, IconPenSparkle, IconX } from './icons';

import './OnboardingModal.scss';

interface Point {
    key: string;
    icon: ReactNode;
    title: string;
    description: string;
}

const getPoints = (): Point[] => [
    {
        key: 'private',
        icon: <IconLock size={4} />,
        title: c('Onboarding').t`Private by default`,
        description: c('Onboarding').t`Your text isn't stored or used to train AI. It stays private, even from us.`,
    },
    {
        key: 'formats',
        icon: <IconFile size={4} />,
        title: c('Onboarding').t`Text, images, and documents`,
        description: c('Onboarding').t`Translate text on photos or documents with their layout kept in place.`,
    },
    {
        key: 'voice',
        icon: <IconPenSparkle size={4} />,
        title: c('Onboarding').t`Tone and context`,
        description: c('Onboarding').t`Set how formal the translation is, add context, and see other ways to say it.`,
    },
];

const getLinks = () => [
    { href: getTermsURL(APPS.PROTONTRANSLATE), label: c('Link').t`Terms` },
    { href: getStaticURL('/translate/privacy-policy'), label: c('Link').t`Privacy` },
];

interface Props {
    open: boolean;
    onClose: () => void;
}

export const OnboardingModal = ({ open, onClose }: Props) => {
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
                {/* The designer's raster export, with the soft shadow the vector mark leaves out. Named by the title below. */}
                <img src={translateMark} width={72} height={55} alt="" className="user-select-none" draggable={false} />
            </div>
            <div className="flex flex-column flex-nowrap gap-5 px-5 pb-5">
                <div className="flex flex-column flex-nowrap gap-2 text-center">
                    <h2 id={titleId} className="translate-onboarding__title m-0 lumo-color-glyph">
                        {getWelcomeToText(TRANSLATE_APP_NAME)}
                    </h2>
                    <p className="m-0 lumo-body-medium lumo-color-glyph-mid">
                        {c('Onboarding').t`Private translation that doesn’t steal your data`}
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
                <div className="flex flex-column flex-nowrap gap-3">
                    <Button color="norm" fullWidth onClick={onClose}>
                        {c('Onboarding').t`Get started`}
                    </Button>
                    <ul className="translate-onboarding__links unstyled m-0 flex flex-nowrap justify-center items-center lumo-body-small">
                        {getLinks().map(({ href, label }) => (
                            <li key={href} className="flex items-center">
                                <a
                                    href={href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="translate-onboarding__link text-no-decoration"
                                >
                                    {label}
                                </a>
                            </li>
                        ))}
                    </ul>
                </div>
            </div>
        </ModalTwo>
    );
};
