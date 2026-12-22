import StandardLoadErrorPage from '@proton/components/containers/app/StandardLoadErrorPage';

import PublicAppLoaderPage from './PublicAppLoaderPage';
import PublicAppMainRoutes from './PublicAppMainRoutes';
import PublicAppStandaloneRoutes from './PublicAppStandaloneRoutes';
import { PublicAppContext } from './state-machine/PublicAppContext';
import { selectBlocking } from './state-machine/publicAppStateMachine';

const PublicAppInteractive = () => {
    const errorMessage = PublicAppContext.useSelector((state) => state.context.errorMessage);
    const isBlocking = PublicAppContext.useSelector(selectBlocking);

    const loadingPage =
        errorMessage === undefined ? <PublicAppLoaderPage /> : <StandardLoadErrorPage errorMessage={errorMessage} />;

    return <PublicAppStandaloneRoutes>{isBlocking ? loadingPage : <PublicAppMainRoutes />}</PublicAppStandaloneRoutes>;
};

export default PublicAppInteractive;
