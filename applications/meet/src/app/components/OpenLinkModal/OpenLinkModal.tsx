import { c } from 'ttag';

import { openNewTab } from '@proton/shared/lib/helpers/browser';
import linkImg from '@proton/styles/assets/img/meet/link.png';

import { ConfirmationModal } from '../ConfirmationModal/ConfirmationModal';

interface OpenLinkModalProps {
    link: string;
    onClose: () => void;
}

export const OpenLinkModal = ({ link, onClose }: OpenLinkModalProps) => {
    return (
        <ConfirmationModal
            icon={
                <img
                    className="w-custom h-custom"
                    src={linkImg}
                    alt=""
                    style={{ '--w-custom': '7.5rem', '--h-custom': '7.5rem' }}
                />
            }
            title={c('Title').t`Open external link`}
            message={
                <>
                    {c('Info').t`This link opens in a new tab. Only continue if you trust the site.`}
                    <span
                        className="block mt-4 color-primary text-break-all overflow-auto max-h-custom"
                        style={{ '--max-h-custom': '4rem' }}
                        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a long link scrolls here, and keyboard users need focus to scroll it
                        tabIndex={0}
                    >
                        {link}
                    </span>
                </>
            }
            primaryText={c('Action').t`Open link`}
            primaryButtonClass="secondary"
            onPrimaryAction={() => {
                onClose();
                openNewTab(link);
            }}
            secondaryText={c('Action').t`Cancel`}
            secondaryButtonClass="tertiary"
            onSecondaryAction={onClose}
            onClose={onClose}
            showCloseButton={false}
        />
    );
};
