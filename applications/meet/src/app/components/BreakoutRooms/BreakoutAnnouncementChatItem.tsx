import { c } from 'ttag';

import type { BreakoutAnnouncementUpdate } from '../../hooks/useMeetingRoomUpdates';

export const BreakoutAnnouncementChatItem = ({ item }: { item: BreakoutAnnouncementUpdate }) => (
    <div className="flex flex-column flex-nowrap gap-1 py-2 px-3 my-2 rounded-lg bg-weak">
        <span className="text-sm text-semibold color-weak">{c('Title').t`Message from the host`}</span>
        <span className="text-break">{item.message}</span>
    </div>
);
