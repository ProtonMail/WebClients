//
// PasskeyPrf.swift
// Proton Pass - Created on 20/11/2026.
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
import CryptoKit
import Foundation
import PassRustCore

extension Data {
    /// The PRF `eval` value turned into a 32-byte hmac-secret salt, as defined by WebAuthn.
    /// The Rust passkey API takes salts as already hashed (`prf_already_hashed`).
    ///
    /// The system is expected to hash eval values before passing them to the credential provider,
    /// but some services don't follow the spec and send raw salts, and the request carries nothing
    /// that tells them apart. Values that are exactly 32 bytes are
    /// therefore assumed to be hashed and returned unchanged; any other length is hashed here.
    /// Known-wrong case: a raw 32-byte eval that the system did not hash is used as-is.
    /// Same rule as Pass iOS so a passkey derives the same secret on both platforms.
    var hmacSecretSalt: Data {
        guard count != 32 else { return self }
        // https://www.w3.org/TR/webauthn-3/#prf-extension
        let input = Data("WebAuthn PRF".utf8) + [0x00] + self
        return Data(SHA256.hash(data: input))
    }
}

@available(macOS 15.0, *)
extension ASAuthorizationPublicKeyCredentialPRFAssertionInput {
    /// Per-credential values take precedence over the global ones, as mandated by WebAuthn's `evalByCredential`
    func values(for credentialId: Data) -> AuthenticatePasskeyPrfIosValues? {
        (perCredentialInputValues?[credentialId] ?? inputValues).map {
            .init(first: $0.saltInput1.hmacSecretSalt, second: $0.saltInput2?.hmacSecretSalt)
        }
    }
}

@available(macOS 15.0, *)
extension ASPasskeyCredentialRequest {
    /// PRF asked by the relying party when registering a passkey, `nil` when not asked
    var registrationPrf: CreatePasskeyPrfInput? {
        guard case let .registration(input) = extensionInput, let prf = input.prf else { return nil }
        return .init(eval: prf.inputValues.map {
            .init(first: $0.saltInput1.hmacSecretSalt, second: $0.saltInput2?.hmacSecretSalt)
        })
    }

    /// PRF values asked by the relying party when authenticating with `credentialId`
    func assertionPrf(for credentialId: Data) -> AuthenticatePasskeyPrfIosValues? {
        guard case let .assertion(input) = extensionInput else { return nil }
        return input.prf?.values(for: credentialId)
    }
}

extension ASPasskeyAssertionCredential {
    func setPrfOutput(_ prf: AuthenticatePasskeyPrfIosValues?) {
        guard #available(macOS 15.0, *), let prf else { return }
        let output = ASAuthorizationPublicKeyCredentialPRFAssertionOutput(first: SymmetricKey(data: prf.first),
                                                                          second: prf.second
                                                                              .map { .init(data: $0) })
        extensionOutput = .init(prf: output)
    }
}

@available(macOS 15.0, *)
extension CreatePasskeyPrfOutput {
    var registrationOutput: ASAuthorizationPublicKeyCredentialPRFRegistrationOutput? {
        guard supported else { return nil }
        guard let first else { return .supported }
        return .init(first: .init(data: first), second: second.map { .init(data: $0) })
    }
}
