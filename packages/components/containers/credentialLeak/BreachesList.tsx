import { c } from 'ttag';

import { useAddresses } from '@proton/account/addresses/hooks';
import { Scroll } from '@proton/atoms/Scroll/Scroll';

import { Tabs } from '../../components/tabs/Tabs';
import BreachListItem from './BreachListItem';
import EmptyBreachListCard from './EmptyBreachListCard';
import { getStyle } from './helpers';
import { BREACH_STATE, type FetchedBreaches, type ListType } from './models';

interface BreachesListProps {
    data: FetchedBreaches[];
    selectedID: string | null;
    onSelect: (id: string) => void;
    type: ListType;
    onViewTypeChange: (type: ListType) => void;
    className?: string;
}

const BreachesList = ({
    data,
    selectedID,
    onSelect,
    type: listType,
    onViewTypeChange,
    className = 'w-full lg:w-1/3 lg:mr-4',
}: BreachesListProps) => {
    const [addresses] = useAddresses();
    const openBreaches = data?.filter((b) => b.resolvedState !== BREACH_STATE.RESOLVED);
    const resolvedBreaches = data?.filter((b) => b.resolvedState === BREACH_STATE.RESOLVED);

    const types: ListType[] = ['open', 'resolved'];
    const tabs = [
        {
            title: c('Title').t`Open`,
            content: (
                <Scroll className="lg:flex flex-column flex-nowrap lg:mr-2 mb-2 w-full h-full overflow-auto max-h-full">
                    {openBreaches.length === 0 ? (
                        <div className="flex lg:hidden">
                            <EmptyBreachListCard listType="open" className="w-full" />
                        </div>
                    ) : (
                        <ul className="unstyled m-0">
                            {openBreaches.map((breach) => {
                                return (
                                    <BreachListItem
                                        data={breach}
                                        key={breach.id}
                                        selected={breach.id === selectedID}
                                        handleClick={() => onSelect(breach.id)}
                                        style={getStyle(breach.severity)}
                                        unread={breach.resolvedState === BREACH_STATE.UNREAD}
                                        hasMultipleAddresses={addresses && addresses?.length > 1}
                                    />
                                );
                            })}
                        </ul>
                    )}
                </Scroll>
            ),
        },
        {
            title: c('Title').t`Resolved`,
            content: (
                <Scroll className="lg:flex flex-column flex-nowrap lg:mr-2 mb-2 w-full h-full overflow-auto max-h-full">
                    {resolvedBreaches.length === 0 ? (
                        <div className="flex lg:hidden">
                            <EmptyBreachListCard listType="resolved" className="w-full" />
                        </div>
                    ) : (
                        <ul className="unstyled m-0">
                            {resolvedBreaches.map((breach) => {
                                return (
                                    <BreachListItem
                                        data={breach}
                                        key={breach.id}
                                        selected={breach.id === selectedID}
                                        handleClick={() => onSelect(breach.id)}
                                        style={getStyle(breach.severity)}
                                        hasMultipleAddresses={addresses && addresses?.length > 1}
                                        resolved
                                    />
                                );
                            })}
                        </ul>
                    )}
                </Scroll>
            ),
        },
    ];

    return (
        <div className={className}>
            <Tabs
                tabs={tabs}
                value={types.findIndex((type) => type === listType)}
                onChange={(index) => onViewTypeChange(types[index])}
                contentClassName="h-full"
                className="h-full flex flex-column flex-nowrap"
            />
        </div>
    );
};

export default BreachesList;
