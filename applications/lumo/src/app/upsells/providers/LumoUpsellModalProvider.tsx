import React, {
    Suspense,
    createContext,
    lazy,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';

import { useConfig } from '@proton/app-context/useConfig';
import { useModalStateWithData } from '@proton/components/components/modalTwo/useModalState';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import type { UPSELL_FEATURE } from '@proton/shared/lib/constants';
import { UPSELL_COMPONENT } from '@proton/shared/lib/constants';
import { getUpsellRefFromApp } from '@proton/shared/lib/helpers/ref';

import { useLumoPlanOptions } from '../../features/plan/useLumoPlanOptions';
import useGuestSafeOfferConfig from '../hooks/useGuestSafeOfferConfig';

import './OfferModal.scss';

// The upsell/offer modals pull the heavy @proton/components payments + offers UI
// (subscription modal, plans, offer modal — ~payments stack). They only ever render after
// a user action (clicking upgrade) or when an offer is available, so lazy-load them to keep
// that UI off the first-paint (guest/composer) critical path.
const LumoPlusUpsellModal = lazy(() => import('../LumoPlusUpsellModal'));
const LumoPlanOptionsModal = lazy(() => import('../../features/plan/components/LumoPlanOptionsModal'));
const LumoPurchaseWelcome = lazy(() => import('../../features/plan/components/LumoPurchaseWelcome'));
const OfferModalRenderer = lazy(() => import('./OfferModalRenderer'));

interface UpsellModalContextValue {
    /** Opens the offer, the plan cards or the Lumo Plus upsell, once the plan options are known. */
    openUpgrade: (feature?: UPSELL_FEATURE) => void;
    openPurchaseWelcome: (tier: LumoTierPlan) => void;
    hasBlackFridayOffer: boolean;
    hasBlackFridayFreeOffer: boolean;
    hasBlackFridayPaidOffer: boolean;
    loadingOffer: boolean;
}

const LumoUpsellModalContext = createContext<UpsellModalContextValue | null>(null);

// Custom event for opening upsell modals
interface OpenLumoUpsellModalEvent extends CustomEvent {
    detail: { feature: UPSELL_FEATURE };
}

interface LumoUpsellModalProviderProps {
    children: React.ReactNode;
}

export const LumoUpsellModalProvider: React.FC<LumoUpsellModalProviderProps> = ({ children }) => {
    const { APP_NAME } = useConfig();
    const { config: offerConfig, isLoading: loadingOffer } = useGuestSafeOfferConfig();

    const { showPlanCards, isLoading: planOptionsLoading } = useLumoPlanOptions();
    const [comparison, setComparison, renderComparison] = useModalStateWithData<{ feature?: UPSELL_FEATURE }>();
    const [welcome, openPurchaseWelcome, renderWelcome] = useModalStateWithData<LumoTierPlan>();

    const offerFlags = useMemo(() => {
        const hasBlackFridayFreeOffer = false; // Keeping for backward compatibility
        const hasBlackFridayPaidOffer = false; // Keeping for backward compatibility

        return {
            hasBlackFridayFreeOffer,
            hasBlackFridayPaidOffer,
            hasBlackFridayOffer: hasBlackFridayFreeOffer || hasBlackFridayPaidOffer,
        };
    }, [offerConfig?.ID]);

    const hasOfferConfigRef = useRef(!!offerConfig);
    hasOfferConfigRef.current = !!offerConfig;

    const [showOfferModal, setShowOfferModal] = useState(false);

    const [lumoPlusUpsellModalProps, setLumoPlusUpsellModal, renderLumoPlusUpsellModal] = useModalStateWithData<{
        feature: UPSELL_FEATURE;
        upsellRef: string;
    }>();

    /** The plan cards when they're on, otherwise an active offer, otherwise the regular Lumo Plus upsell modal. */
    const openUpgradeModal = useCallback(
        (feature?: UPSELL_FEATURE) => {
            if (showPlanCards) {
                setComparison({ feature });
                return;
            }
            // Offers come from the user's other Proton plans and don't know about Lumo tiers, so they only replace
            // the upsells from before the plan cards.
            if (hasOfferConfigRef.current) {
                setShowOfferModal(true);
                return;
            }
            if (!feature) {
                return;
            }
            const upsellRef = getUpsellRefFromApp({ app: APP_NAME, feature, component: UPSELL_COMPONENT.BUTTON }) || '';
            setLumoPlusUpsellModal({ feature, upsellRef });
        },
        [APP_NAME, showPlanCards, setComparison, setLumoPlusUpsellModal]
    );

    // An upgrade clicked before the plan options are known waits for them, so it isn't sent to the wrong modal.
    const [pendingUpgrade, setPendingUpgrade] = useState<{ feature?: UPSELL_FEATURE }>();
    useEffect(() => {
        if (pendingUpgrade && !planOptionsLoading) {
            setPendingUpgrade(undefined);
            openUpgradeModal(pendingUpgrade.feature);
        }
    }, [pendingUpgrade, planOptionsLoading, openUpgradeModal]);

    const openUpgrade = useCallback(
        (feature?: UPSELL_FEATURE) => {
            if (planOptionsLoading) {
                setPendingUpgrade({ feature });
                return;
            }
            openUpgradeModal(feature);
        },
        [planOptionsLoading, openUpgradeModal]
    );

    // Listen for custom events to open modals
    useEffect(() => {
        const handleOpenModal = (event: Event) => {
            openUpgrade((event as OpenLumoUpsellModalEvent).detail.feature);
        };

        window.addEventListener('open-lumo-upsell-modal', handleOpenModal);

        return () => {
            window.removeEventListener('open-lumo-upsell-modal', handleOpenModal);
        };
    }, [openUpgrade]);

    const contextValue = useMemo<UpsellModalContextValue>(
        () => ({
            hasBlackFridayOffer: offerFlags.hasBlackFridayOffer,
            hasBlackFridayFreeOffer: offerFlags.hasBlackFridayFreeOffer,
            hasBlackFridayPaidOffer: offerFlags.hasBlackFridayPaidOffer,
            loadingOffer,
            openUpgrade,
            openPurchaseWelcome,
        }),
        [
            offerFlags.hasBlackFridayOffer,
            offerFlags.hasBlackFridayFreeOffer,
            offerFlags.hasBlackFridayPaidOffer,
            loadingOffer,
            openUpgrade,
            openPurchaseWelcome,
        ]
    );

    return (
        <LumoUpsellModalContext.Provider value={contextValue}>
            {children}

            {/* Render Lumo Plus upsell modal when no offer is available */}
            {renderLumoPlusUpsellModal && lumoPlusUpsellModalProps.data && (
                <Suspense fallback={null}>
                    <LumoPlusUpsellModal
                        modalProps={lumoPlusUpsellModalProps}
                        upsellRef={lumoPlusUpsellModalProps.data.upsellRef}
                    />
                </Suspense>
            )}

            <Suspense fallback={null}>
                {showPlanCards && renderComparison && comparison.data && (
                    <LumoPlanOptionsModal
                        modalProps={comparison}
                        feature={comparison.data.feature}
                        onFirstPurchase={openPurchaseWelcome}
                    />
                )}
                {renderWelcome && welcome.data && <LumoPurchaseWelcome modalProps={welcome} tier={welcome.data} />}
            </Suspense>

            {offerConfig && (
                <Suspense fallback={null}>
                    <OfferModalRenderer
                        offerConfig={offerConfig}
                        showModal={showOfferModal}
                        onClose={() => setShowOfferModal(false)}
                    />
                </Suspense>
            )}
        </LumoUpsellModalContext.Provider>
    );
};

// Utility function to dispatch modal opening events
export const openLumoUpsellModal = (feature: UPSELL_FEATURE, contextMessage?: string) => {
    window.dispatchEvent(
        new CustomEvent('open-lumo-upsell-modal', {
            detail: { feature, contextMessage },
        })
    );
};

/** Opens the plan comparison and welcome dialogs, and reads the offer flags. */
export const useLumoUpsellModal = (): UpsellModalContextValue => {
    const context = useContext(LumoUpsellModalContext);
    if (!context) {
        throw new Error('useLumoUpsellModal must be used within a LumoUpsellModalProvider');
    }
    return context;
};
