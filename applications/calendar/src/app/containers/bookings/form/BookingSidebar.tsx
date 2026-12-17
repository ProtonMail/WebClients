import { Scroll } from '@proton/atoms/Scroll/Scroll';
import { useIsNgc } from '@proton/components/hooks/useIsNgc';
import clsx from '@proton/utils/clsx';

import { BookingManagement } from './BookingsPageManagement';

import './BookingSidebar.scss';

export const BookingSidebar = () => {
    const isNgc = useIsNgc();
    return (
        <div
            className={clsx(
                'booking-sidebar-container ui-standard flex flex-column w-full sm:w-custom ',
                isNgc ? 'canvas-border canvas-radius' : 'bg-lowered border-right border-weak'
            )}
            style={{ '--sm-w-custom': '25.5rem' }}
        >
            <div className="self-end bg-norm mt-4 mr-4 absolute rounded-full ">
                <BookingManagement.Header />
            </div>

            <Scroll className="flex-1 w-full">
                <div className="mt-8 pl-6 pr-4 py-4">
                    <BookingManagement.Form />
                </div>
            </Scroll>

            <div className="p-6">
                <BookingManagement.Buttons />
            </div>
        </div>
    );
};
