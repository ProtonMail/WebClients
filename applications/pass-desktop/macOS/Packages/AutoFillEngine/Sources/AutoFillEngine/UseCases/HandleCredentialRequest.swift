//
// HandleCredentialRequest.swift
// Proton Pass - Created on 09/04/2026.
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
//

@preconcurrency import AuthenticationServices
import Core
import Foundation
import PassRustCore

protocol HandleCredentialRequestUseCase: Sendable {
    func callAsFunction(context: ASCredentialProviderExtensionContext,
                        request: any ASCredentialRequest) async throws
}

struct HandleCredentialRequest: HandleCredentialRequestUseCase {
    let bridge: any HostAppBridgeProtocol
    let calculateTotpToken: any CalculateTotpTokenUseCase
    let resolvePasskeyChallenge: any ResolvePasskeyChallengeUseCase

    func callAsFunction(context: ASCredentialProviderExtensionContext,
                        request: any ASCredentialRequest) async throws {
        guard let combinedId = request.credentialIdentity.recordIdentifier else {
            throw ASExtensionError(.credentialIdentityNotFound)
        }
        let credentials = try await bridge.requestCredentials(combinedId: combinedId)
        let credential = try credential(for: request, combinedId: combinedId, credentials: credentials)
        await bridge.recordTelemetry(.fillSucceeded(method: .suggestion,
                                                    origin: .unknown,
                                                    credentialType: .init(request),
                                                    matched: true,
                                                    association: .notApplicable,
                                                    hasAdvancedUrlRule: credentials.hasAdvancedUrlRule,
                                                    searchUsed: false))
        await context.perform(request: .autoFill(credential))
    }
}

private extension HandleCredentialRequest {
    func credential(for request: ASCredentialRequest,
                    combinedId: String,
                    credentials: BridgedCredentials) throws -> any ASAuthorizationCredential {
        if let passwordRequest = request as? ASPasswordCredentialRequest {
            return ASPasswordCredential(user: passwordRequest.credentialIdentity.user,
                                        password: credentials.password)
        }

        if #available(macOS 15.0, *), request is ASOneTimeCodeCredentialRequest {
            let token = try calculateTotpToken(uri: credentials.totpUri, currentDate: .now)
            return ASOneTimeCodeCredential(code: token)
        }

        if #available(macOS 15.0, *),
           let request = request as? ASPasskeyCredentialRequest,
           let credentialIdentity = request.credentialIdentity as? ASPasskeyCredentialIdentity {
            guard let passkey = credentials.passkeys.first(where: {
                      $0.rpId == credentialIdentity.relyingPartyIdentifier &&
                          $0.userName == credentialIdentity.userName &&
                          Data(base64Encoded: $0.credentialId) == credentialIdentity.credentialID
                  }),
                  let keyData = Data(base64Encoded: passkey.content),
                  let userHandle = Data(base64Encoded: passkey.userHandle) else {
                throw AutoFillError.passkeyNotFound(combinedId)
            }
            let rpId = credentialIdentity.relyingPartyIdentifier
            let response = try resolvePasskeyChallenge(relyingPartyIdentifier: rpId,
                                                       clientDataHash: request.clientDataHash,
                                                       passkey: keyData,
                                                       prf: request
                                                           .assertionPrf(for: credentialIdentity.credentialID))
            let credential = ASPasskeyAssertionCredential(userHandle: userHandle,
                                                          relyingParty: passkey.rpId,
                                                          signature: response.signature,
                                                          clientDataHash: response.clientDataHash,
                                                          authenticatorData: response.authenticatorData,
                                                          credentialID: response.credentialId)
            credential.setPrfOutput(response.prf)
            return credential
        }

        throw AutoFillError.unknownCredentialRequest
    }
}
