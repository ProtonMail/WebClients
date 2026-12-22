import type { ReactNode } from 'react';
import { useContext } from 'react';

import { ModalContext } from '@proton/components/components/modalTwo/Modal';
import ModalFooter from '@proton/components/components/modalTwo/ModalFooter';
import { ModalHeaderCloseButton } from '@proton/components/components/modalTwo/ModalHeader';
import lumoHardHat from '@proton/styles/assets/img/lumo/lumo-hard-hat.svg';
import clsx from '@proton/utils/clsx';

import type { ScamCheckSign } from './scamCheckSigns';
import { ScamCheckTone, getScamCheckTitle } from './scamCheckSigns';

interface Props {
    sign?: ScamCheckSign;
    tapeMoving?: boolean;
    bodyTestId?: string;
    children: ReactNode;
    footer: ReactNode;
}

const ScamCheckFrame = ({ sign, tapeMoving = false, bodyTestId, children, footer }: Props) => {
    const { id } = useContext(ModalContext);
    const tone = sign?.tone ?? ScamCheckTone.BRAND;

    return (
        <>
            <ModalHeaderCloseButton buttonProps={{ className: 'shrink-0 absolute right-0 top-0 mt-3 mr-3' }} />
            <div
                className={clsx(
                    'scam-check-art relative flex justify-center items-end pt-6',
                    `scam-check-art--${tone}`
                )}
            >
                {sign && (
                    <span className="scam-check-sign absolute inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm text-semibold color-norm bg-norm">
                        <sign.Icon className="scam-check-sign-icon shrink-0" />
                        {sign.label}
                    </span>
                )}
                <img src={lumoHardHat} alt="" className="scam-check-art-image relative" />
            </div>
            <div aria-hidden="true" className={clsx('scam-check-tape', tapeMoving && 'scam-check-tape--moving')} />
            <div className="px-8 pt-6" data-testid={bodyTestId}>
                <h1 id={id} className="text-2xl text-bold mt-0 mb-2">
                    {getScamCheckTitle()}
                </h1>
                {children}
            </div>
            <ModalFooter>{footer}</ModalFooter>
        </>
    );
};

export default ScamCheckFrame;
