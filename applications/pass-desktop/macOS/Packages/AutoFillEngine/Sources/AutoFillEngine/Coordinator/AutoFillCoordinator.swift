//
// AutoFillCoordinator.swift
// Proton Pass - Created on 25/09/2025.
// Copyright (c) 2025 Proton Technologies AG
//
// This file is part of Proton Pass.
//
// Proton Pass is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Proton Pass is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Proton Pass. If not, see https://www.gnu.org/licenses/.

import AuthenticationServices
import Core
import DesignSystem
import FactoryKit
import Macro
import SwiftUI

@MainActor
public final class AutoFillCoordinator<Delegate: AutoFillCoordinatorDelegate> {
    @LazyInjected(\UseCaseContainer.handleAutoFillAction) private var handleAutoFillAction
    @LazyInjected(\UseCaseContainer.handleCredentialRequest) private var handleCredentialRequest
    @LazyInjected(\ContextContainer.hostAppBridge) private var hostAppBridge

    private let context: ASCredentialProviderExtensionContext
    public weak var delegate: Delegate?

    public init(context: ASCredentialProviderExtensionContext) {
        self.context = context
    }
}

public extension AutoFillCoordinator {
    func setUpAndStart(mode: AutoFillMode) {
        switch mode {
        case .configuration:
            showConfigurationView()

        case let .autoFillWithoutInteraction(request):
            Task { @MainActor [weak self] in
                guard let self else { return }
                await autofillWithoutInteraction(for: request)
            }

        case let .autoFill(request):
            Task { @MainActor [weak self] in
                guard let self else { return }
                await autofill(for: request)
            }

        case let .showAllLogins(serviceIdentifiers, passkeyCredentialRequestParams):
            ContextContainer.shared.register(serviceIdentifiers: serviceIdentifiers,
                                             passkeyCredentialRequestParams: passkeyCredentialRequestParams)

            showLoginListView()

        case let .passkeyRegistration(request):
            ContextContainer.shared.register(passkeyRegistrationRequest: request)
            showLoginListView(isPasskeyRegistration: true)

        case .showOneTimeCodes:
            // Show all login items with 2FA set up to let users manually select and autofill 2FA code
            // But this seems to only be supported on iOS (broken since 18.4 or so).
            // On macOS if indexed logins don't match, then users have no way to trigger the extension.
            // Double check later if future macOS versions support this use case
            context.cancel(reason: .failed)

        case .textInsertion:
            // Text insertion is not supported on macOS/macCatalyst as of iOS/macOS 26
            context.cancel(reason: .failed)
        }
    }
}

// MARK: - UI presentation

private extension AutoFillCoordinator {
    func showView(_ view: some View) {
        guard let delegate else {
            context.cancelRequest(withError: AutoFillError.delegateNotSet)
            return
        }
        delegate.removeLastChildViewControllerFromParent()
        let viewController = delegate.setRootView(view)
        delegate.setLastChildViewController(viewController)
    }

    func showConfigurationView() {
        let view = ConfigurationView(onClose: { [weak self] in
            guard let self else { return }
            cancelAutoFill()
        })
        showView(view)
    }

    func showLoginListView(isPasskeyRegistration: Bool = false) {
        showHostStatusView { [weak self] state in
            guard let self else { return }
            if isPasskeyRegistration, state.passkeysDisabled {
                await hostAppBridge.recordTelemetry(.passkeyCreationFailed(.policyBlocked))
                return handle(AutoFillError.passkeysDisabled)
            }
            let view = LoginListView(onResult: { [weak self] result in
                guard let self else { return }
                switch result {
                case let .success(action):
                    handle(action)

                case .failure(AutoFillError.hostLocked):
                    showLoginListView(isPasskeyRegistration: isPasskeyRegistration)

                case let .failure(error):
                    handle(error)
                }
            })
            showView(view)
        }
    }

    /// Wait for the host app to be running and unlocked, then call `onUnlocked`
    func showHostStatusView(onUnlocked: @escaping @MainActor (HostAppState) async -> Void) {
        let view = HostStatusView(onUnlocked: onUnlocked,
                                  onClose: { [weak self] in
                                      guard let self else { return }
                                      cancelAutoFill()
                                  })
        showView(view)
    }
}

// MARK: - AutoFill operations

private extension AutoFillCoordinator {
    func autofillWithoutInteraction(for request: any ASCredentialRequest) async {
        await withHostAppState { state in
            do {
                guard state.isUnlocked else { throw ASExtensionError(.userInteractionRequired) }
                try await handleCredentialRequest(context: context, request: request)
            } catch {
                // No UI to show errors or wait for an unlock (the host may have locked since
                // its state was read): let macOS fall back to the interactive flow
                context.cancelRequest(withError: ASExtensionError(.userInteractionRequired))
            }
        }
    }

    func autofill(for request: any ASCredentialRequest) async {
        await withHostAppState { state in
            if state.isUnlocked {
                handle(request)
            } else {
                // Keep the extension open and fill the selected login once the host is unlocked
                showHostStatusView { [weak self] _ in
                    guard let self else { return }
                    handle(request)
                }
            }
        }
    }

    func withHostAppState(perform: (HostAppState) async throws -> Void) async {
        do {
            let state = try await hostAppBridge.getHostState()
            try await perform(state)
        } catch {
            context.cancel(reason: .failed)
        }
    }

    func handle(_ request: ASCredentialRequest) {
        performRetryingWhenLocked(block: { [weak self] in
            guard let self else { return }
            try await handleCredentialRequest(context: context, request: request)
        }, onFailure: { [hostAppBridge] error in
            await hostAppBridge.recordTelemetry(.fillFailed(method: .suggestion,
                                                            origin: .unknown,
                                                            credentialType: .init(request),
                                                            error: .init(error),
                                                            searchUsed: false))
        })
    }

    func handle(_ action: AutoFillAction) {
        performRetryingWhenLocked(block: { [weak self] in
            guard let self else { return }
            try await handleAutoFillAction(context: context, action: action)
        }, onFailure: { [hostAppBridge] error in
            guard let credentialType = action.credentialType,
                  let telemetry = action.listTelemetry else { return }
            await hostAppBridge.recordTelemetry(.fillFailed(method: .list,
                                                            origin: telemetry.origin,
                                                            credentialType: credentialType,
                                                            error: .init(error),
                                                            searchUsed: telemetry.isSearchUsed))
        })
    }

    func performRetryingWhenLocked(block: @escaping () async throws -> Void,
                                   onFailure: @escaping (any Error) async -> Void) {
        perform(block: { [weak self] in
            guard let self else { return }
            do {
                try await block()
            } catch {
                guard let state = try? await hostAppBridge.getHostState(), !state.isUnlocked else {
                    throw error
                }
                showHostStatusView { [weak self] _ in
                    guard let self else { return }
                    performRetryingWhenLocked(block: block, onFailure: onFailure)
                }
            }
        }, onFailure: onFailure)
    }

    func perform(block: @escaping () async throws -> Void,
                 onFailure: @escaping (any Error) async -> Void) {
        guard let delegate else {
            context.cancelRequest(withError: AutoFillError.delegateNotSet)
            return
        }
        Task { [weak self] in
            guard let self else { return }
            do {
                delegate.showLoadingSpinner()
                try await block()
                delegate.hideLoadingSpinner()
            } catch {
                await onFailure(error)
                delegate.hideLoadingSpinner()
                handle(error)
            }
        }
    }

    func handle(_ error: any Error) {
        guard let delegate else {
            context.cancelRequest(withError: AutoFillError.delegateNotSet)
            return
        }
        delegate.alert(error: error,
                       title: #localized("An error occurred"),
                       cancelTitle: #localized("Cancel"),
                       onCancel: { [weak self] in
                           guard let self else { return }
                           cancelAutoFill()
                       })
    }

    func cancelAutoFill() {
        context.cancel(reason: .userCanceled)
    }
}
