import { useHistory, useLocation } from 'react-router-dom';

/** Query parameter that opens the free trial card modal, used by the link of the reminder email. */
const FREE_TRIAL_URL_PARAM = 'byoe-free-trial';

/** Whether the URL asks for the free trial card modal, and how to remove that request once it is closed. */
export const useFreeTrialCardModalFromUrl = () => {
    const { pathname, search, hash } = useLocation();
    const history = useHistory();

    const isRequested = new URLSearchParams(search).has(FREE_TRIAL_URL_PARAM);

    const clearRequest = () => {
        const params = new URLSearchParams(search);
        params.delete(FREE_TRIAL_URL_PARAM);
        history.replace({ pathname, search: params.toString(), hash });
    };

    return { isRequested, clearRequest };
};
