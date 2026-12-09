//
// ContextContainer.swift
// Proton Pass - Created on 25/12/2025.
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

@preconcurrency import AuthenticationServices
import FactoryKit
import Foundation

final class ContextContainer: SharedContainer, AutoRegistering {
    static let shared = ContextContainer()
    let manager = ContainerManager()

    func autoRegister() {
        manager.defaultScope = .singleton
    }

    func register(serviceIdentifiers: [ASCredentialServiceIdentifier] = [],
                  passkeyCredentialRequestParams: ASPasskeyCredentialRequestParameters? = nil,
                  passkeyRegistrationRequest: (any ASCredentialRequest)? = nil) {
        self.serviceIdentifiers.register { serviceIdentifiers }
        self.passkeyCredentialRequestParams.register { passkeyCredentialRequestParams }
        self.passkeyRegistrationRequest.register { passkeyRegistrationRequest }
        // Safari keeps the extension process alive: start each request with a fresh icon cache
        favIconsProvider.reset(.scope)
    }
}

extension ContextContainer {
    var serviceIdentifiers: Factory<[ASCredentialServiceIdentifier]> {
        self { [] }.unique
    }

    var passkeyCredentialRequestParams: Factory<ASPasskeyCredentialRequestParameters?> {
        self { nil }.unique
    }

    var passkeyRegistrationRequest: Factory<(any ASCredentialRequest)?> {
        self { nil }.unique
    }

    var hostAppBridge: Factory<any HostAppBridgeProtocol> {
        self { HostAppBridge() }
    }

    var favIconsProvider: Factory<any FavIconsProviderProtocol> {
        self { FavIconsProvider(bridge: self.hostAppBridge()) }.cached
    }
}
