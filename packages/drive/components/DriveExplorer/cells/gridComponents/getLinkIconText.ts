import { getNodeTypeDescription } from '../../../../modules/intl';
import type { NodeType } from '../../../../sdk';

/** The icon is the only content of the grid item's button, so its alt text names the item and its type */
export const getLinkIconText = ({ name, type, mediaType }: { name: string; type: NodeType; mediaType?: string }) =>
    `${name}, ${getNodeTypeDescription(type, mediaType)}`;
