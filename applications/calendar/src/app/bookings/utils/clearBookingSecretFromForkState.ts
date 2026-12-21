/**
 * Before redirecting to the login, `requestFork` saves the URL to come back to in session storage, under a key
 * starting with `f`. For a booking page that URL ends with `#<booking secret>`, and nothing removes it afterwards.
 * Once the booking page is loaded again, delete the entries that contain this page's secret.
 * Entries without the secret are not touched.
 */
export const clearBookingSecretFromForkState = (bookingSecret: string) => {
    if (!bookingSecret) {
        return;
    }

    Object.keys(sessionStorage)
        .filter((key) => key.startsWith('f') && sessionStorage.getItem(key)?.includes(`#${bookingSecret}`))
        .forEach((key) => sessionStorage.removeItem(key));
};
