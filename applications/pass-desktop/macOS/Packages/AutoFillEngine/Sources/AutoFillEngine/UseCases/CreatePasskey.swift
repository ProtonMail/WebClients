//
// CreatePasskey.swift
// Proton Pass - Created on 08/06/2026.
// Copyright (c) 2026 Proton Technologies AG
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
import PassRustCore

protocol CreatePasskeyUseCase: Sendable {
    func callAsFunction(login: LoginUiModel,
                        request: any ASCredentialRequest) throws -> CreatePasskeyResponse
}

struct CreatePasskey: CreatePasskeyUseCase {
    func callAsFunction(login: LoginUiModel, request: any ASCredentialRequest) throws -> CreatePasskeyResponse {
        guard let request = request as? ASPasskeyCredentialRequest,
              let credentialIdentity = request.credentialIdentity as? ASPasskeyCredentialIdentity else {
            throw AutoFillError.canNotCompletePasskeyRegistration
        }
        let manager = try PasskeyManager()
        let supportedAlgorithms = request.supportedAlgorithms.map { Int64($0.rawValue) }
        let serviceIdentifier = credentialIdentity.serviceIdentifier.identifier
        let createRequest = CreatePasskeyIosRequest(serviceIdentifier: serviceIdentifier,
                                                    rpId: credentialIdentity.relyingPartyIdentifier,
                                                    userName: credentialIdentity.userName,
                                                    userHandle: credentialIdentity.userHandle,
                                                    clientDataHash: request.clientDataHash,
                                                    supportedAlgorithms: supportedAlgorithms,
                                                    prf: registrationPrf(request))
        let response = try manager.generateIosPasskey(request: createRequest)
        return .init(passkey: response.passkey,
                     keyId: response.keyId,
                     domain: response.domain,
                     rpId: response.rpId,
                     rpName: response.rpName,
                     userName: response.userName,
                     userDisplayName: response.userDisplayName,
                     userId: response.userId,
                     credentialId: response.credentialId,
                     clientDataHash: response.clientDataHash,
                     userHandle: response.userHandle,
                     attestationObject: response.attestationObject,
                     prf: response.prf)
    }

    private func registrationPrf(_ request: ASPasskeyCredentialRequest) -> CreatePasskeyPrfInput? {
        guard #available(macOS 15.0, *) else { return nil }
        return request.registrationPrf
    }
}
