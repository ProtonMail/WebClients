import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';

import { useLumoLimits } from '../../plan/useLumoLimits';
import { useProjects } from './useProjects';

/** Whether the user can create one more project; tells them why not when the plan is still loading. */
export const useProjectLimit = () => {
    const projects = useProjects();
    const { limits, isLoading } = useLumoLimits();
    const { createNotification } = useNotifications();

    const checkCanCreateProject = (): 'allowed' | 'loading' | 'limit' => {
        if (isLoading) {
            // translator: Notification when creating a project is blocked while subscription details are loading.
            createNotification({ text: c('collider_2025:Info').t`Checking your plan, try again in a moment.` });
            return 'loading';
        }
        return projects.length < limits.maxProjects ? 'allowed' : 'limit';
    };

    return { checkCanCreateProject };
};
