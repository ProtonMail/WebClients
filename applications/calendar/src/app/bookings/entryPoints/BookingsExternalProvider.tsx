import type { ReactNode } from 'react';
import React, { createContext, useContext } from 'react';

interface BookingExternalContextInterface {
    isGuest: boolean;
    draftKey?: string;
}

const BookingExternalContext = createContext<BookingExternalContextInterface | undefined>(undefined);

interface BookingExternalProviderProps {
    isGuest: boolean;
    draftKey?: string;
    children: ReactNode;
}

export const BookingExternalProvider = ({ isGuest, draftKey, children }: BookingExternalProviderProps) => {
    return <BookingExternalContext.Provider value={{ isGuest, draftKey }}>{children}</BookingExternalContext.Provider>;
};

export const useBookingsProvider = () => {
    const context = useContext(BookingExternalContext);
    if (context === undefined) {
        throw new Error('useGuest must be used within a GuestProvider');
    }
    return context;
};
