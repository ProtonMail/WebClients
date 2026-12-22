import { useLocation } from 'react-router-dom';

import AccountLoaderPage from '../AccountLoaderPage';
import { getHasDarkSignupLayout } from './theme/getThemeFromLocation';

/** The app's loader, dark like the static loader on the pages that draw their own dark layout */
const PublicAppLoaderPage = () => {
    const location = useLocation();
    return <AccountLoaderPage className={getHasDarkSignupLayout(location) ? 'ui-prominent bg-norm' : undefined} />;
};

export default PublicAppLoaderPage;
