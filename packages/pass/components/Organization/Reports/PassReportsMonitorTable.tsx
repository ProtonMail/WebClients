import type { FC } from 'react';

import { c } from 'ttag';

import Info from '@proton/components/components/link/Info';
import Table from '@proton/components/components/table/Table';
import TableBody from '@proton/components/components/table/TableBody';
import TableCell from '@proton/components/components/table/TableCell';
import TableHeader from '@proton/components/components/table/TableHeader';
import TableHeaderCell from '@proton/components/components/table/TableHeaderCell';
import TableRow from '@proton/components/components/table/TableRow';
import Time from '@proton/components/components/time/Time';
import { useFlag } from '@proton/unleash/useFlag';

import type { MonitorReport } from '../../../lib/organization/types';
import { TableRowLoading } from '../../Layout/Table/TableRowLoading';

type Props = {
    reports: MonitorReport[];
    loading: boolean;
};

const EllipsisHeaderCell: FC<{ label: string }> = ({ label }) => (
    <TableHeaderCell title={label}>
        <span className="block overflow-hidden" style={{ textOverflow: 'ellipsis' }}>
            {label}
        </span>
    </TableHeaderCell>
);

export const PassReportsMonitorTable: FC<Props> = ({ reports, loading }) => {
    const showCompromised = useFlag('PassCompromisedPasswordsReport');

    return (
        <Table responsive="cards" borderWeak>
            <TableHeader>
                <TableRow>
                    <TableHeaderCell className="w-1/4">{c('Title').t`User`}</TableHeaderCell>
                    <EllipsisHeaderCell label={c('Title').t`Reused passwords`} />
                    <EllipsisHeaderCell label={c('Title').t`Inactive 2FA`} />
                    <EllipsisHeaderCell label={c('Title').t`Weak passwords`} />
                    {showCompromised && <EllipsisHeaderCell label={c('Title').t`Compromised passwords`} />}
                    <EllipsisHeaderCell label={c('Title').t`Excluded items`} />
                    <EllipsisHeaderCell label={c('Title').t`Email breaches`} />
                    <TableHeaderCell>
                        {c('Title').t`Last updated`}{' '}
                        <Info
                            className="color-weak"
                            questionMark
                            title={c('Info').t`The most recent data update, excluding breaches.`}
                        />
                    </TableHeaderCell>
                </TableRow>
            </TableHeader>
            <TableBody>
                {loading ? (
                    <TableRowLoading rows={1} cells={showCompromised ? 8 : 7} />
                ) : (
                    reports.map((report) => {
                        return (
                            <TableRow key={report.primaryEmail}>
                                <TableCell
                                    label={c('Title').t`User`}
                                    className="text-ellipsis"
                                    title={report.primaryEmail}
                                >
                                    {report.primaryEmail}
                                </TableCell>
                                <TableCell label={c('Title').t`Reused passwords`}>{report.ReusedPasswords}</TableCell>
                                <TableCell label={c('Title').t`Inactive 2FA`}>{report.Inactive2FA}</TableCell>
                                <TableCell label={c('Title').t`Weak passwords`}>{report.WeakPasswords}</TableCell>
                                {showCompromised && (
                                    <TableCell label={c('Title').t`Compromised passwords`}>
                                        {report.CompromisedPasswords}
                                    </TableCell>
                                )}
                                <TableCell label={c('Title').t`Excluded items`}>{report.ExcludedItems}</TableCell>
                                <TableCell label={c('Title').t`Email breaches`}>{report.emailBreachCount}</TableCell>
                                <TableCell label={c('Title').t`Last updated`}>
                                    {report.ReportTime && <Time format="PPp">{report.ReportTime}</Time>}
                                </TableCell>
                            </TableRow>
                        );
                    })
                )}
            </TableBody>
        </Table>
    );
};
