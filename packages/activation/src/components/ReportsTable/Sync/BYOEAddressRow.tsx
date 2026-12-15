import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import useSettingsLink from '@proton/components/components/link/useSettingsLink';
import TableCell from '@proton/components/components/table/TableCell';
import TableRow from '@proton/components/components/table/TableRow';
import { APPS } from '@proton/shared/lib/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';

import { ApiSyncState } from '../../../api/api.interface';
import { getBYOEAddressProvider } from '../../../byoe/getBYOEAddressProvider';
import { ImportType } from '../../../interface';
import type { Sync } from '../../../logic/sync/sync.interface';
import ReportsTableCell from '../ReportsTableCell';
import SyncRowStatus from './SyncRowStatus';

interface Props {
    address: Address;
    sync: Sync | undefined;
}

export const BYOEAddressRow = ({ address, sync }: Props) => {
    const goToSettings = useSettingsLink();

    const isAddressDisconnected = !sync || sync.state !== ApiSyncState.ACTIVE;

    return (
        <TableRow data-testid="reportsTable:byoeAddressRow">
            <ReportsTableCell
                provider={getBYOEAddressProvider(address)}
                product={ImportType.MAIL}
                title={address.Email}
            />
            <TableCell className="easy-switch-table-size">-</TableCell>
            <TableCell className="easy-switch-table-status">
                {!isAddressDisconnected ? (
                    <SyncRowStatus state={sync!.state} />
                ) : (
                    <span className="color-weak">{c('Address status').t`Disconnected`}</span>
                )}
            </TableCell>
            <TableCell className="easy-switch-table-actions">
                <Button
                    size="small"
                    onClick={() => {
                        goToSettings('/identity-addresses#addresses', APPS.PROTONMAIL);
                    }}
                >
                    {c('Action').t`Manage addresses`}
                </Button>
            </TableCell>
        </TableRow>
    );
};
