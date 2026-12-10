import { useEffect } from 'react';

import { c } from 'ttag';

import Table from '@proton/components/components/table/Table';
import TableBody from '@proton/components/components/table/TableBody';
import { SettingsCardSection } from '@proton/components/containers/account/SettingsCardSection';
import { getSettingsCardTableProps } from '@proton/components/containers/account/getSettingsCardTableProps';
import { BRAND_NAME } from '@proton/shared/lib/constants';

import { loadDashboard } from '../../logic/actions';
import {
    selectActiveImporterEntriesByDate,
    selectActiveImportersErrors,
} from '../../logic/importers/importers.selectors';
import { selectReportEntriesByDate } from '../../logic/reports/reports.selectors';
import { useEasySwitchDispatch, useEasySwitchSelector } from '../../logic/store';
import { useImporterOrganizations } from '../../oles/useImporterOrganizations';
import ImporterRow from './Importers/ImporterRow';
import OrganizationImportRow from './Organization/OrganizationImportRow';
import ReportRow from './Reports/ReportRow';
import ReportsTableInfos from './ReportsTableInfos';

const ImportsTable = () => {
    const reportEntries = useEasySwitchSelector(selectReportEntriesByDate);
    const activeImporterEntries = useEasySwitchSelector(selectActiveImporterEntriesByDate);
    const { importErrors } = useEasySwitchSelector(selectActiveImportersErrors);
    const dispatch = useEasySwitchDispatch();

    const [organizationImports = []] = useImporterOrganizations();

    useEffect(() => {
        const request = dispatch(loadDashboard());
        return () => {
            request.abort();
        };
    }, []);

    const hasOrganizationImports = organizationImports.length > 0;
    const hasPersonalImports = reportEntries.length > 0 || activeImporterEntries.length > 0;
    const emptyText = c('Info').t`No import history.`;

    const personalTable = (
        <Table hasActions {...getSettingsCardTableProps()}>
            <TableBody>
                {activeImporterEntries.map(({ activeImporter, importer }) => (
                    <ImporterRow key={activeImporter.localID} activeImporter={activeImporter} importer={importer} />
                ))}
                {reportEntries.map(({ summary, report }) => (
                    <ReportRow key={summary.localID} reportSummary={summary} report={report} />
                ))}
            </TableBody>
        </Table>
    );

    // The card is flush for the tables, so the text in it gets the padding of the table cells
    const renderContent = () => {
        if (!hasOrganizationImports) {
            return hasPersonalImports ? personalTable : <div className="color-weak">{emptyText}</div>;
        }

        return (
            <>
                <h3 className="text-rg text-bold px-4 pt-4 mb-0">{c('Title header').t`Organization migrations`}</h3>
                <Table hasActions {...getSettingsCardTableProps()}>
                    <TableBody>
                        {organizationImports.map((io) => (
                            <OrganizationImportRow key={io.ImporterOrganizationID} importerOrganization={io} />
                        ))}
                    </TableBody>
                </Table>
                <h3 className="text-rg text-bold px-4 pt-4 mb-0 border-top border-weak">
                    {c('Title header').t`Personal accounts`}
                </h3>
                {hasPersonalImports ? personalTable : <div className="p-4 color-weak">{emptyText}</div>}
            </>
        );
    };

    return (
        <SettingsCardSection
            title={c('Title').t`Imports`}
            description={c('Info')
                .t`Import show one-time transfers of email, calendars, contacts, or files into your ${BRAND_NAME} account.`}
            notice={
                hasPersonalImports &&
                importErrors.length > 0 && (
                    <div className="flex flex-column gap-2">
                        <ReportsTableInfos />
                    </div>
                )
            }
            flush={hasOrganizationImports || hasPersonalImports}
        >
            {renderContent()}
        </SettingsCardSection>
    );
};

export default ImportsTable;
