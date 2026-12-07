import { CHECKLIST_DISPLAY_TYPE } from '@proton/shared/lib/interfaces/Checklist';

import { useGetStartedChecklist } from '../../containers/onboardingChecklist/provider/GetStartedChecklistProvider';
import UserOnboardingMessageListPlaceholder from '../onboarding/checklist/messageListPlaceholder/UserOnboardingMessageListPlaceholder';
import EmptyView from './EmptyView/EmptyView';

interface Props {
    isSearch: boolean;
    isUnread: boolean;
}

const EmptyListPlaceholder = ({ isSearch, isUnread }: Props) => {
    const { displayState, canDisplayChecklist } = useGetStartedChecklist();

    if (canDisplayChecklist && displayState === CHECKLIST_DISPLAY_TYPE.FULL) {
        return <UserOnboardingMessageListPlaceholder location="emptyPlaceholder" />;
    }

    return <EmptyView isSearch={isSearch} isUnread={isUnread} />;
};

export default EmptyListPlaceholder;
