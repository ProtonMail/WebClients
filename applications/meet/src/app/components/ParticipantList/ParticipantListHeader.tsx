import { c } from 'ttag';

import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectMaxParticipants } from '@proton/meet/store/slices/currentMeeting';
import { selectIsWaitingRoomHost } from '@proton/meet/store/slices/waitingRoomSlice';

import { SideBarTitle } from '../../atoms/SideBar/SideBarTitle';
import { SideBarSearch } from '../SideBarSearch/SideBarSearch';

type Props = {
    isSearchOn: boolean;
    searchExpression: string;
    setSearchExpression: (value: string) => void;
    setIsSearchOn: (value: boolean) => void;
    participantsCount: number;
};

export const ParticipantListHeader = ({
    isSearchOn,
    searchExpression,
    setSearchExpression,
    setIsSearchOn,
    participantsCount,
}: Props) => {
    const maxParticipants = useMeetSelector(selectMaxParticipants);
    const isWaitingRoomHost = useMeetSelector(selectIsWaitingRoomHost);

    return (
        <div className="flex items-center w-full">
            {isSearchOn ? (
                <SideBarSearch
                    searchExpression={searchExpression}
                    setSearchExpression={setSearchExpression}
                    setIsSearchOn={setIsSearchOn}
                    placeholder={c('Placeholder').t`Find...`}
                />
            ) : (
                <div className="text-semibold flex items-center flex-nowrap">
                    <div className="flex items-baseline gap-1 flex-nowrap">
                        <SideBarTitle className="text-semibold text-3xl text-ellipsis m-0">{c('Title')
                            .t`Participants`}</SideBarTitle>
                        {!isWaitingRoomHost && (
                            <span className="text-semibold text-sm color-hint text-tabular-nums">
                                {maxParticipants
                                    ? `(${participantsCount}/${maxParticipants})`
                                    : `(${participantsCount})`}
                            </span>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};
