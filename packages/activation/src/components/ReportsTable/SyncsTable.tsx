import type { ReactNode } from 'react';
import { useEffect } from 'react';

import { c } from 'ttag';

import Table from '@proton/components/components/table/Table';
import TableBody from '@proton/components/components/table/TableBody';
import { SettingsCardSection } from '@proton/components/containers/account/SettingsCardSection';
import { getSettingsCardTableProps } from '@proton/components/containers/account/getSettingsCardTableProps';
import { MAIL_APP_NAME } from '@proton/shared/lib/constants';

import { useSyncsTableRows } from '../../hooks/useSyncsTableRows';
import { loadDashboard } from '../../logic/actions';
import { useEasySwitchDispatch } from '../../logic/store';
import { BYOEAddressRow } from './Sync/BYOEAddressRow';
import SyncRow from './Sync/SyncRow';

interface Props {
    /** Shown between the section header and the card */
    notice?: ReactNode;
}

export const SyncsTable = ({ notice }: Props) => {
    const { byoeAddresses, otherSyncs } = useSyncsTableRows();
    const dispatch = useEasySwitchDispatch();

    useEffect(() => {
        const request = dispatch(loadDashboard());
        return () => {
            request.abort();
        };
    }, []);

    const hasSyncs = otherSyncs.length > 0 || byoeAddresses.length > 0;

    return (
        <SettingsCardSection
            title={c('Title').t`Connected emails`}
            description={c('Info').t`Connect and manage your external mailboxes in ${MAIL_APP_NAME}.`}
            notice={notice}
            flush={hasSyncs}
        >
            {hasSyncs ? (
                <Table hasActions {...getSettingsCardTableProps()}>
                    <TableBody>
                        {byoeAddresses.map(({ address, sync }) => (
                            <BYOEAddressRow key={address.Email} address={address} sync={sync} />
                        ))}
                        {otherSyncs.map((sync) => (
                            <SyncRow key={sync.id} sync={sync} />
                        ))}
                    </TableBody>
                </Table>
            ) : (
                <div className="color-weak">{c('Info').t`No connected addresses.`}</div>
            )}
        </SettingsCardSection>
    );
};
