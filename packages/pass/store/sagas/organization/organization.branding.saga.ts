import { call, put, select, takeEvery, takeLeading } from 'redux-saga/effects';

import type { Organization } from '@proton/shared/lib/interfaces/Organization';

import { getOrganizationBranding as fetchOrganizationBranding } from '../../../lib/organization/organization.requests';
import { PassFeature } from '../../../types/api/features';
import type { OrganizationBranding } from '../../../types/data/organization';
import type { Maybe, MaybeNull } from '../../../types/utils';
import { getOrganizationBranding } from '../../actions/creators/organization';
import { getUserFeaturesSuccess } from '../../actions/creators/user';
import { selectRequest } from '../../request/selectors';
import type { RequestEntry, RequestStatus } from '../../request/types';
import { selectOrganization } from '../../selectors/organization';
import { selectFeatureFlag } from '../../selectors/user';

/** Re-resolves the organization logo. Booting from cache does not run a full
 * sync, so the logo would otherwise only refresh on the next full sync. */
function* getOrganizationBrandingWorker({ meta }: ReturnType<typeof getOrganizationBranding.intent>) {
    try {
        const enabled: boolean = yield select(selectFeatureFlag(PassFeature.PassOrganizationLogo));
        if (!enabled) throw new Error('Organization logo disabled');

        const organization: MaybeNull<Organization> = yield select(selectOrganization);
        if (!organization) throw new Error('Missing organization');

        const branding: OrganizationBranding = yield call(fetchOrganizationBranding);
        yield put(getOrganizationBranding.success(meta.request.id, branding));
    } catch (error) {
        yield put(getOrganizationBranding.failure(meta.request.id, error));
    }
}

/** A cached boot requests the branding before the feature flags are
 * revalidated, so it reads the cached flags. When those predate the flag (a
 * cache written by an older build, or before the rollout), the request bails
 * out and nothing retries it. Retry once the fresh flags enable the logo,
 * unless the branding was already resolved during this session. */
function* onFeatureFlags() {
    const enabled: boolean = yield select(selectFeatureFlag(PassFeature.PassOrganizationLogo));
    if (!enabled) return;

    const request: Maybe<RequestEntry<RequestStatus>> = yield select(selectRequest(getOrganizationBranding.requestID()));

    if (request?.status !== 'success') yield put(getOrganizationBranding.intent());
}

export default function* watcher() {
    yield takeLeading(getOrganizationBranding.intent.match, getOrganizationBrandingWorker);
    yield takeEvery(getUserFeaturesSuccess.match, onFeatureFlags);
}
