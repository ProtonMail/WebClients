import { c } from 'ttag';

import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { Href } from '@proton/atoms/Href/Href';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';
import dropboxLogo from '@proton/styles/assets/img/import/providers/dropbox.svg';
import onedriveLogo from '@proton/styles/assets/img/import/providers/onedrive.png';
import clsx from '@proton/utils/clsx';

export type DriveKnowledgeBaseProvider = 'dropbox' | 'onedrive';

// TODO: also send the account import flow events (any.web.account_import_flow) for Dropbox/OneDrive
// once they have a real import (needs `dropbox`/`onedrive` added to the funnel's provider list)
const getKnowledgeBaseProviders = (): {
    id: DriveKnowledgeBaseProvider;
    name: string;
    logo: string;
    kbPath: string;
}[] => [
    { id: 'dropbox', name: c('Action').t`Dropbox`, logo: dropboxLogo, kbPath: '/import-files-dropbox' },
    { id: 'onedrive', name: c('Action').t`OneDrive`, logo: onedriveLogo, kbPath: '/import-files-one-drive' },
];

interface Props {
    onClick: (provider: DriveKnowledgeBaseProvider) => void;
    className?: string;
}

/** Dropbox and OneDrive have no import yet: the buttons open the knowledge base article explaining how to move the files. */
export const DriveKnowledgeBaseImportButtons = ({ onClick, className }: Props) => (
    <>
        {getKnowledgeBaseProviders().map(({ id, name, logo, kbPath }) => (
            <ButtonLike
                key={id}
                as={Href}
                href={getKnowledgeBaseUrl(kbPath)}
                shape="outline"
                color="weak"
                className={clsx('inline-flex items-center gap-2 rounded-lg', className)}
                onClick={() => onClick(id)}
            >
                <img src={logo} alt="" className="w-4" />
                <span>{name}</span>
            </ButtonLike>
        ))}
    </>
);
