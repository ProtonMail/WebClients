//
// CreatePasskeyResponse.swift
// Proton Pass - Created on 08/01/2026.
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

import Foundation
import PassRustCore

struct CreatePasskeyResponse: Hashable {
    let passkey: Data
    let keyId: String
    let domain: String
    let rpId: String?
    let rpName: String
    let userName: String
    let userDisplayName: String
    let userId: Data
    let credentialId: Data
    let clientDataHash: Data
    let userHandle: Data?
    let attestationObject: Data
    let prf: CreatePasskeyPrfOutput?
}
