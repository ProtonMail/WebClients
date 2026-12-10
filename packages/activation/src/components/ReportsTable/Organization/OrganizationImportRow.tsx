import { memo } from 'react';

import { format } from 'date-fns';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import useSettingsLink from '@proton/components/components/link/useSettingsLink';
import TableCell from '@proton/components/components/table/TableCell';
import TableRow from '@proton/components/components/table/TableRow';
import { IcArrowRight } from '@proton/icons/icons/IcArrowRight';
import { IcCheckmarkCircleFilled } from '@proton/icons/icons/IcCheckmarkCircleFilled';
import { IcClock } from '@proton/icons/icons/IcClock';
import { dateLocale } from '@proton/shared/lib/i18n';

import type { ApiImporterOrganization } from '../../../api/api.interface';
import { ApiImporterOrganizationState } from '../../../api/api.interface';
import { getImportProviderFromApiProvider } from '../../../helpers/getImportProviderFromApiProvider';
import { OLES_PROVIDERS, getProviderRouteSlug, isProviderSupported } from '../../../oles/providers';

interface Props {
    importerOrganization: ApiImporterOrganization;
}

const OrganizationImportRow = ({ importerOrganization }: Props) => {
    const goToSettings = useSettingsLink();

    const { Provider, DomainName, CreateTime, State } = importerOrganization;
    const provider = getImportProviderFromApiProvider(Provider);
    // Organization migrations only surface supported providers, so we render their OLES branding
    // (e.g. Outlook shown as "Microsoft") directly; the guard just narrows the type for the lookup.
    if (!isProviderSupported(provider)) {
        return null;
    }
    const olesProvider = OLES_PROVIDERS[provider];
    const createTime = Number(CreateTime);
    const isMigrated = State === ApiImporterOrganizationState.FINALIZED;

    return (
        <TableRow>
            <TableCell>
                <div className="flex">
                    <div className="shrink-0 mr-2 hidden md:flex">
                        <img src={olesProvider.iconSrc} alt="" className="self-center mr-4" width={20} />
                    </div>
                    <div className="flex-1">
                        <div className="w-full text-ellipsis" title={DomainName}>
                            {DomainName}
                        </div>
                        <div className="color-weak">{olesProvider.brandName}</div>
                    </div>
                </div>
            </TableCell>
            <TableCell label={c('Title header').t`Date`} className="color-weak">
                {Number.isFinite(createTime) ? (
                    <time>{format(createTime * 1000, 'PPp', { locale: dateLocale })}</time>
                ) : (
                    '-'
                )}
            </TableCell>
            <TableCell className="easy-switch-table-status">
                {isMigrated ? (
                    <div className="inline-flex gap-2 color-success items-center">
                        <IcCheckmarkCircleFilled />
                        <span>{c('Import status').t`Migrated`}</span>
                    </div>
                ) : (
                    <div className="inline-flex gap-2 color-weak items-center">
                        <IcClock />
                        <span>{c('Import status').t`In progress`}</span>
                    </div>
                )}
            </TableCell>
            <TableCell className="easy-switch-table-actions">
                <Button
                    size="small"
                    icon
                    shape="ghost"
                    onClick={() =>
                        goToSettings(`/easy-switch/migration-assistant?provider=${getProviderRouteSlug(provider)}`)
                    }
                    title={c('Action').t`Manage migration`}
                >
                    <IcArrowRight />
                </Button>
            </TableCell>
        </TableRow>
    );
};

export default memo(OrganizationImportRow);
