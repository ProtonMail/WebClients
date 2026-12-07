import { runSaga } from 'redux-saga';

import * as requests from '../../../lib/organization/organization.requests';
import { PassFeature } from '../../../types/api/features';
import { sagaSetup } from '../../../utils/tests/saga';
import { getOrganizationBranding } from '../../actions/creators/organization';
import { getUserFeaturesSuccess } from '../../actions/creators/user';
import type { RequestState } from '../../request/types';
import watcher from './organization.branding.saga';

vi.mock('../../../lib/organization/organization.requests', () => ({ getOrganizationBranding: vi.fn() }));

const fetchOrganizationBranding = vi.mocked(requests.getOrganizationBranding);

const BRANDING = { logo: 'data:image/png;base64,AAAA', showName: true };

const getState = (options: { enabled: boolean; request?: RequestState }) => ({
    user: { features: { [PassFeature.PassOrganizationLogo]: options.enabled } },
    organization: { organization: { ID: 'org-id' } },
    request: options.request ?? {},
});

const featuresSuccess = () =>
    getUserFeaturesSuccess('user::features::get::user-id', {
        features: { [PassFeature.PassOrganizationLogo]: true },
        variants: {},
    });

const isBrandingIntent = (action: any) => getOrganizationBranding.intent.match(action);

describe('organization branding saga', () => {
    beforeEach(() => {
        fetchOrganizationBranding.mockReset();
        fetchOrganizationBranding.mockResolvedValue(BRANDING);
    });

    test('fetches the branding when fresh flags enable it and it was not resolved yet', async () => {
        const saga = sagaSetup(getState({ enabled: true }));
        const task = runSaga(saga.options, watcher);

        saga.options.dispatch(featuresSuccess());
        await saga.nextTick();

        expect(saga.dispatched.filter(isBrandingIntent)).toHaveLength(1);
        expect(fetchOrganizationBranding).toHaveBeenCalledTimes(1);
        expect(saga.dispatched).toContainEqual(expect.objectContaining({ payload: BRANDING }));

        task.cancel();
    });

    test('does not fetch when the flag is still off', async () => {
        const saga = sagaSetup(getState({ enabled: false }));
        const task = runSaga(saga.options, watcher);

        saga.options.dispatch(featuresSuccess());
        await saga.nextTick();

        expect(saga.dispatched.filter(isBrandingIntent)).toHaveLength(0);
        expect(fetchOrganizationBranding).not.toHaveBeenCalled();

        task.cancel();
    });

    test('does not fetch again when the branding was already resolved', async () => {
        const requestID = getOrganizationBranding.requestID();
        const request = { [requestID]: { status: 'success', requestedAt: 0, maxAge: 0 } } as unknown as RequestState;

        const saga = sagaSetup(getState({ enabled: true, request }));
        const task = runSaga(saga.options, watcher);

        saga.options.dispatch(featuresSuccess());
        await saga.nextTick();

        expect(saga.dispatched.filter(isBrandingIntent)).toHaveLength(0);
        expect(fetchOrganizationBranding).not.toHaveBeenCalled();

        task.cancel();
    });
});
