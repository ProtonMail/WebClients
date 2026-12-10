import { c } from 'ttag';

import MiddleEllipsis from '@proton/components/components/ellipsis/MiddleEllipsis';
import type { CellDefinitionConfig } from '@proton/drive/components/DriveExplorer/types';
import { SignatureIcon } from '@proton/drive/components/SignatureIcon/SignatureIcon';
import { getNodeTypeDescription } from '@proton/drive/modules/intl';
import { nodeTypeComparator, stringComparator, SortField } from '@proton/drive/modules/sorting';
import { NodeType } from '@proton/drive/sdk';
import { getFileIcon } from '@proton/file-icons/getFileIcon';
import { MimeAlbum } from '@proton/file-icons/icons/MimeAlbum';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';
import { splitExtension } from '@proton/shared/lib/helpers/file';
import { rtlSanitize } from '@proton/shared/lib/helpers/string';

export interface NameCellProps {
    uid: string;
    name: string;
    type: NodeType;
    mediaType?: string;
    thumbnailUrl?: string;
    haveSignatureIssues: boolean | undefined;
    isInvitation?: boolean;
}

const CHARACTERS_BEFORE_EXTENSION = 1; // The dot before the extension

export const NameCell = ({
    name,
    type,
    mediaType,
    thumbnailUrl,
    isInvitation = false,
    haveSignatureIssues = false,
}: NameCellProps) => {
    const sanitized = rtlSanitize(name);
    const isFile = type === NodeType.File || type === NodeType.Photo;
    const [, extension] = isFile ? splitExtension(sanitized) : ['', ''];

    const hasExtension = extension.length > 0;
    const charsToDisplayEnd = hasExtension ? extension.length + CHARACTERS_BEFORE_EXTENSION : 0;
    const NodeIcon = getFileIcon(type === NodeType.File || type === NodeType.Photo ? mediaType || '' : 'Folder');
    // The name is visible next to the icon, so the icon only tells the type
    const typeDescription = getNodeTypeDescription(type, mediaType);

    return (
        <span className="flex items-center flex-nowrap mr-4">
            {type === NodeType.Album && (
                <MimeAlbum
                    alt={typeDescription}
                    className="shrink-0 file-browser-list-item--icon mr-2"
                    // TODO: Create a proper scss file for this cell
                    style={isInvitation ? { filter: 'grayscale(100%)' } : undefined}
                />
            )}
            {type !== NodeType.Album &&
                (thumbnailUrl ? (
                    <img
                        src={thumbnailUrl}
                        alt={typeDescription}
                        className="file-browser-list-item--thumbnail shrink-0 mr-2"
                        style={isInvitation ? { filter: 'grayscale(100%)' } : undefined}
                    />
                ) : (
                    <NodeIcon
                        alt={typeDescription}
                        className="shrink-0 file-browser-list-item--icon mr-2"
                        style={isInvitation ? { filter: 'grayscale(100%)' } : undefined}
                    />
                ))}
            <SignatureIcon haveSignatureIssues={haveSignatureIssues} type={type} className="mr-2 shrink-0" />
            <MiddleEllipsis
                charsToDisplayEnd={charsToDisplayEnd}
                text={sanitized}
                displayTitle={false}
                displayTooltip
                data-testid={'name-cell'}
                splitOnlyTooLong
            />
        </span>
    );
};

export const defaultNameCellConfig: CellDefinitionConfig = {
    id: 'name',
    headerText: c('Label').t`Name`,
    className: 'flex-1',
    sortField: SortField.name,
    sortConfig: [
        { field: SortField.nodeType, comparator: nodeTypeComparator, direction: SORT_DIRECTION.ASC },
        { field: SortField.name, comparator: stringComparator },
    ],
    testId: 'column-name',
};
