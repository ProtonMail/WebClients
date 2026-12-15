import { c } from 'ttag';

import { SideBarTitle } from '../../atoms/SideBar/SideBarTitle';
import { SideBarSearch } from '../SideBarSearch/SideBarSearch';

type Props = {
    isSearchOn: boolean;
    searchExpression: string;
    setSearchExpression: (value: string) => void;
    setIsSearchOn: (value: boolean) => void;
};

export const ParticipantListHeader = ({ isSearchOn, searchExpression, setSearchExpression, setIsSearchOn }: Props) => {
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
                    <SideBarTitle className="text-ellipsis m-0">{c('Title').t`Participants`}</SideBarTitle>
                </div>
            )}
        </div>
    );
};
