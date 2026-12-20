import type { ReactNode } from 'react';

import { clsx } from 'clsx';

import { IcExclamationCircle } from '@proton/icons/icons/IcExclamationCircle';

import { IconSparkle } from './icons';

import './Notice.scss';

interface Props {
    /**
     * `upsell`: a limit a plan lifts, said as what the plan gives, with a button to it. `problem`: what went wrong, and
     * what to do about it.
     */
    tone: 'upsell' | 'problem';
    title: string;
    children: ReactNode;
    /** Buttons, the one to press first first */
    actions?: ReactNode;
    icon?: ReactNode;
}

/** A message in place of a translation: a title, a sentence or two, and what can be done next. */
export const Notice = ({ tone, title, children, actions, icon }: Props) => (
    <div
        className={clsx('translate-notice flex flex-nowrap items-start gap-3', `translate-notice--${tone}`)}
        role={tone === 'problem' ? 'alert' : 'status'}
    >
        <span className="translate-notice__icon flex items-center justify-center shrink-0" aria-hidden="true">
            {icon ?? (tone === 'upsell' ? <IconSparkle size={6} /> : <IcExclamationCircle size={6} />)}
        </span>
        <div className="flex flex-column flex-nowrap items-start gap-3 min-w-0">
            <div className="flex flex-column flex-nowrap gap-1">
                <p className="m-0 lumo-title-small lumo-color-glyph">{title}</p>
                <p className="m-0 lumo-body-medium lumo-color-glyph-mid">{children}</p>
            </div>
            {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
    </div>
);
