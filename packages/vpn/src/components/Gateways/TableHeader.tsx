import { c, msgid } from 'ttag';

import { Checkbox } from '@proton/atoms/Checkbox/Checkbox';
import { TableCell } from '@proton/atoms/Table/TableCell';
import { TableRow } from '@proton/atoms/Table/TableRow';

import type { GatewayGroup, GatewayUser } from '../../types/Gateway';

interface TableHeaderProps {
    entities: GatewayUser[] | GatewayGroup[];
    selectedEntities: GatewayUser[] | GatewayGroup[];
    onSelectAllEntities: () => void;
    label: string;
}

export const TableHeader = ({ label, entities, selectedEntities, onSelectAllEntities }: TableHeaderProps) => (
    <TableRow>
        <TableCell>
            <div className="flex gap-4 w-full items-center">
                <Checkbox checked={entities.length <= selectedEntities.length} onChange={onSelectAllEntities} />
                <span className="text-bold">{label}</span>
                {selectedEntities.length > 0 && (
                    <span className="text-sm color-weak">
                        {c('Info').ngettext(
                            msgid`${selectedEntities.length} selected`,
                            `${selectedEntities.length} selected`,
                            selectedEntities.length
                        )}
                    </span>
                )}
            </div>
        </TableCell>
    </TableRow>
);
