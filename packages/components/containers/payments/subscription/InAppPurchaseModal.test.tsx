import { act, fireEvent, render, screen } from '@testing-library/react';

import { PLANS } from '@proton/payments/core/constants';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';

import InAppPurchaseModal from './InAppPurchaseModal';

vi.mock('@proton/atoms/Portal/Portal');

const androidLumo = buildSubscription(PLANS.LUMO, { ID: 'android-lumo', External: SubscriptionPlatform.Android });
const androidMail = buildSubscription(PLANS.MAIL, { ID: 'android-mail', External: SubscriptionPlatform.Android });
const iosLumo = buildSubscription(PLANS.LUMO, { ID: 'ios-lumo', External: SubscriptionPlatform.iOS });
const webMail = buildSubscription(PLANS.MAIL, { ID: 'web-mail', External: SubscriptionPlatform.Default });

const androidParagraphs = [
    'Your plan was purchased using an Android app. So to make changes to your plan or update your payment details, you’ll need to go to the Google Play Store.',
    'Just sign in to your Play Store account, then press Subscriptions.',
];
const iosParagraphs = [
    'Your plan was purchased using an iOS app. So to make changes to your plan or update your payment details, you’ll need to go to the Apple App Store.',
    'Just sign in to your Apple App Store account, then select Subscriptions.',
];
const bothStoresParagraphs = [
    'Your plans were purchased using the Android and iOS apps. So to make changes to your plans or update your payment details, you’ll need to go to the store you used for each plan.',
    'For Google Play: sign in to your Play Store account, then press Subscriptions.',
    'For Apple App Store: sign in to your Apple App Store account, then select Subscriptions.',
];

const getTexts = () =>
    Array.from(screen.getByTestId('InAppPurchaseModal/text').parentElement!.querySelectorAll('p')).map(
        (element) => element.textContent
    );

it('should trigger onClose when user presses the button', async () => {
    const onClose = vi.fn();
    render(<InAppPurchaseModal onClose={onClose} open={true} subscriptions={[androidLumo]} />);

    await act(async () => {
        fireEvent.click(screen.getByTestId('InAppPurchaseModal/onClose'));
    });

    expect(onClose).toHaveBeenCalled();
});

it('should render the Google Play text for an Android subscription', () => {
    render(<InAppPurchaseModal onClose={() => {}} open={true} subscriptions={[androidLumo]} />);

    expect(screen.getByText('Manage your subscription on Google Play')).toBeInTheDocument();
    expect(getTexts()).toEqual(androidParagraphs);
});

it('should render the Apple App Store text for an iOS subscription', () => {
    render(<InAppPurchaseModal onClose={() => {}} open={true} subscriptions={[iosLumo]} />);

    expect(screen.getByText('Manage your subscription on Apple App Store')).toBeInTheDocument();
    expect(getTexts()).toEqual(iosParagraphs);
});

it('should only talk about the store subscription when a web subscription is next to it', () => {
    render(<InAppPurchaseModal onClose={() => {}} open={true} subscriptions={[webMail, iosLumo]} />);

    expect(screen.getByText('Manage your subscription on Apple App Store')).toBeInTheDocument();
    expect(getTexts()).toEqual(iosParagraphs);
});

it('should name each store once when several subscriptions come from the same store', () => {
    render(<InAppPurchaseModal onClose={() => {}} open={true} subscriptions={[androidMail, androidLumo]} />);

    expect(screen.getByText('Manage your subscription on Google Play')).toBeInTheDocument();
    expect(getTexts()).toEqual(androidParagraphs);
});

it('should write one message for subscriptions from Google Play and the Apple App Store', () => {
    render(<InAppPurchaseModal onClose={() => {}} open={true} subscriptions={[iosLumo, androidMail]} />);

    expect(screen.getByText('Manage your subscriptions on Google Play and Apple App Store')).toBeInTheDocument();
    expect(getTexts()).toEqual(bothStoresParagraphs);
});

it.each([
    { name: 'only web subscriptions', subscriptions: [webMail] },
    { name: 'no subscriptions', subscriptions: [] },
])('should immediately close with $name', ({ subscriptions }) => {
    const onClose = vi.fn();
    const { container } = render(<InAppPurchaseModal onClose={onClose} open={true} subscriptions={subscriptions} />);

    expect(onClose).toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
});
