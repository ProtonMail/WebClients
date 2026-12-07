import {
    getOrganization as coreGetOrganization,
    getOrganizationSettings as coreGetOrganizationSettings,
    getOrganizationKeys,
    getOrganizationLogo,
} from '@proton/shared/lib/api/organization';
import type {
    OrganizationSettings as CoreOrganizationSettings,
    Organization,
} from '@proton/shared/lib/interfaces/Organization';
import type { OrganizationKey } from '@proton/shared/lib/interfaces/OrganizationKey';

import type { OrganizationState } from '../../store/reducers/organization';
import type {
    MemberMonitorReportList,
    OrganizationGetResponse,
    OrganizationUpdatePasswordPolicyInput,
    OrganizationUrlPauseEntryDto,
    PassPlanResponse,
} from '../../types/api/pass';
import type { OrganizationBranding, OrganizationSettings } from '../../types/data/organization';
import type { MaybeNull } from '../../types/utils';
import { logger } from '../../utils/logger';
import { api } from '../api/api';
import { imageResponsetoDataURL } from '../api/images';
import { createPageIterator } from '../api/utils';
import { isPassB2BPlan } from '../b2b/b2b.utils';
import type { OrganizationReportDTO, PauseListEntryAddDTO, PauseListEntryUpdateDTO } from './types';

const getUserOrganization = async (): Promise<MaybeNull<Organization>> => {
    try {
        logger.info(`[User] Syncing organization info`);
        return (await api<{ Organization: Organization }>(coreGetOrganization())).Organization;
    } catch {
        return null;
    }
};

const NO_BRANDING: OrganizationBranding = { logo: null, showName: false };

/** Resolves the organization logo from the core settings endpoint. The logo is
 * returned as a data URL so that it can be rendered in every client context:
 * the extension popup cannot load it from a plain URL since it has no session
 * cookie, and the request runs in the worker where the API client lives.
 *
 * Throws on failure rather than falling back to `NO_BRANDING`: the boot
 * revalidation stores whatever this resolves to, so swallowing a transient
 * error here would wipe an already resolved logo until the next success. */
export const getOrganizationBranding = async (): Promise<OrganizationBranding> => {
    const { LogoID, ShowName } = await api<CoreOrganizationSettings>(coreGetOrganizationSettings());
    if (!LogoID || !ShowName) return NO_BRANDING;

    const response = await api<Response>({
        ...getOrganizationLogo(LogoID),
        output: 'raw',
        sideEffects: false,
    });

    /** `imageResponsetoDataURL` swallows decoding errors: treat a missing
     * data URL as a failure too, for the same reason. */
    const logo = await imageResponsetoDataURL(response);
    if (!logo) throw new Error('Could not resolve organization logo');

    return { logo, showName: true };
};

export const getOrganizationSettings = async (): Promise<OrganizationGetResponse> =>
    (await api({ url: 'pass/v1/organization', method: 'get' })).Organization;

export const setOrganizationSettings = async (
    settings: Partial<OrganizationSettings>
): Promise<OrganizationGetResponse> =>
    (
        await api({
            url: 'pass/v1/organization/settings',
            method: 'put',
            data: settings,
        })
    ).Organization;

export const getOrganizationKey = async (): Promise<OrganizationKey> => api(getOrganizationKeys());

/** `branding` is behind the `PassOrganizationLogo` feature flag: when it is off
 * we skip the two extra calls the logo costs and reset to the default branding.
 *
 * `fallback` is the branding currently in the store: callers replace the whole
 * organization slice with this result, so a failed logo request must keep what
 * was already resolved instead of clearing it. */
export const getOrganization = async (
    branding: boolean,
    fallback: OrganizationBranding = NO_BRANDING
): Promise<MaybeNull<OrganizationState>> => {
    const organization = await getUserOrganization();
    if (!organization) return null;

    const [{ Settings, CanUpdate }, orgBranding] = await Promise.all([
        getOrganizationSettings(),
        branding ? getOrganizationBranding().catch(() => fallback) : NO_BRANDING,
    ]);

    return { settings: Settings, canUpdate: CanUpdate, organization, branding: orgBranding };
};

export const getOrganizationForPlan = async (
    plan: PassPlanResponse,
    branding: boolean,
    fallback?: OrganizationBranding
): Promise<MaybeNull<OrganizationState>> => (isPassB2BPlan(plan) ? getOrganization(branding, fallback) : null);

export const setPasswordGeneratorPolicySettings = async (
    settings: OrganizationUpdatePasswordPolicyInput
): Promise<OrganizationGetResponse> =>
    (
        await api({
            url: 'pass/v1/organization/settings/password_policy',
            method: 'put',
            data: settings,
        })
    ).Organization;

export const getOrganizationReports = async ({
    page,
    pageSize,
}: OrganizationReportDTO): Promise<MemberMonitorReportList> =>
    (
        await api({
            url: 'pass/v1/organization/report',
            method: 'get',
            params: { Page: page, PageSize: pageSize },
        })
    ).Report;

export const getUrlPauseList = async (): Promise<OrganizationUrlPauseEntryDto[]> =>
    createPageIterator({
        request: async (Since) => {
            const { Entries } = await api({
                url: 'pass/v1/organization/urlpause',
                method: 'get',
                params: Since ? { Since } : {},
            });

            return { data: Entries.Entries ?? [], cursor: Entries.LastID };
        },
    })();

export const addUrlPauseListEntry = async (data: PauseListEntryAddDTO): Promise<OrganizationUrlPauseEntryDto> =>
    (
        await api({
            url: 'pass/v1/organization/urlpause',
            method: 'post',
            data: {
                Url: data.url,
                Values: data.values,
            },
        })
    ).Entry;

export const updateUrlPauseListEntry = async (data: PauseListEntryUpdateDTO) =>
    api({
        url: `pass/v1/organization/urlpause/${data.id}`,
        method: 'put',
        data: { ...data.values },
    });

export const deleteUrlPauseListEntry = async (id: string) =>
    api({
        url: `pass/v1/organization/urlpause/${id}`,
        method: 'delete',
    });
