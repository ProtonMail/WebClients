# @proton/lumo-plans

The Lumo plan picker (Free, Lumo Basic, Lumo Plus, Lumo Ultra) and the purchase flow behind it, for every app sold through Lumo plans: Lumo and Translate.

- `getLumoPlanState` / `useLumoPlanState`: a signed-in user's Lumo tier, and what they can buy or ask for.
- `LumoPlansProvider`: what the plan screens need from the app: the tier and offer, whether this is a native mobile app, and the app's telemetry and post-purchase callbacks.
- `useLumoPlanOptions`, `useLumoPlanPurchase`: which plans to offer, their prices, and the shared Payments checkout.
- `components/LumoPlanOptionsModal`: the plan table, opened from the apps' upgrade buttons. It needs the shared `SubscriptionModalProvider` from `@proton/payments-ui` above it.

For UI changes, follow the [Lumo UI documentation](../lumo-ui/docs/design-system.md).
