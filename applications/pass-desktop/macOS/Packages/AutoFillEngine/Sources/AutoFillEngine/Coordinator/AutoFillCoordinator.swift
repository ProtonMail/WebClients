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
    @LazyInjected(\UseCaseContainer.openHostApp) private var openHostApp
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

            showView(HostStatusView(onUnlocked: showLoginListView, onClose: { [weak self] in
                guard let self else { return }
                cancelAutoFill()
            }))

        case let .passkeyRegistration(request):
            ContextContainer.shared.register(passkeyRegistrationRequest: request)
            showView(HostStatusView(onUnlocked: showPasskeyRegistrationListView,
                                    onClose: { [weak self] in
                                        guard let self else { return }
                                        cancelAutoFill()
                                    }))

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
        let view = ConfigurationView(isLoggedIn: .random(), onClose: { [weak self] in
            guard let self else { return }
            cancelAutoFill()
        })
        showView(view)
    }

    func showLoginListView() {
        let view = LoginListView(onResult: { [weak self] result in
            guard let self else { return }
            switch result {
            case let .success(action):
                handle(action)
            case let .failure(error):
                handle(error)
            }
        })
        showView(view)
    }

    func showPasskeyRegistrationListView() {
        let view = LoginListView(onResult: { [weak self] result in
            guard let self else { return }
            switch result {
            case let .success(action):
                handle(action)
            case let .failure(error):
                handle(error)
            }
        })
        showView(view)
    }
}

// MARK: - AutoFill operations

private extension AutoFillCoordinator {
    func autofillWithoutInteraction(for request: any ASCredentialRequest) async {
        await withHostAppState { state in
            if state.isUnlocked {
                handle(request)
            } else {
                context.cancelRequest(withError: ASExtensionError(.userInteractionRequired))
            }
        }
    }

    func autofill(for request: any ASCredentialRequest) async {
        await withHostAppState { state in
            if state.isUnlocked {
                handle(request)
            } else {
                guard let delegate else {
                    context.cancelRequest(withError: AutoFillError.delegateNotSet)
                    return
                }

                let title = state.isRunning
                    ? #localized("Proton Pass is locked")
                    : #localized("Proton Pass is not running")
                let message = state.isRunning
                    ? #localized("Please unlock Proton Pass to use Proton Pass AutoFill extension.")
                    : #localized("Please open Proton Pass to use Proton Pass AutoFill extension.")
                delegate.alert(title: title,
                               message: message,
                               primaryButtonTitle: #localized("Open Proton Pass"),
                               onPrimary: { [weak self] in
                                   guard let self else { return }
                                   openHostApp()
                                   cancelAutoFill()
                               },
                               cancelTitle: #localized("Cancel"),
                               onCancel: { [weak self] in
                                   guard let self else { return }
                                   cancelAutoFill()
                               })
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
        perform { [weak self] in
            guard let self else { return }
            try await handleCredentialRequest(context: context, request: request)
        }
    }

    func handle(_ action: AutoFillAction) {
        perform { [weak self] in
            guard let self else { return }
            try await handleAutoFillAction(context: context, action: action)
        }
    }

    func perform(block: @escaping () async throws -> Void) {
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
