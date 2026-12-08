//
// PasskeyUiModel.swift
// Proton Pass - Created on 03/06/2026.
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

import Core
import Foundation

struct PasskeyUiModel: Identifiable, Equatable {
    var id: String {
        keyId
    }

    let keyId: String
    let rpId: String
    let userName: String
    let userHandle: String
    let credentialId: String
    let domain: String
    let creationDate: Date
    let creationDateString: String
    let deviceName: String
    let appVersion: String

    init(keyId: String,
         rpId: String,
         userName: String,
         userHandle: String,
         credentialId: String,
         domain: String,
         createTime: Int,
         deviceName: String,
         appVersion: String) {
        self.keyId = keyId
        self.rpId = rpId
        self.userName = userName
        self.userHandle = userHandle
        self.credentialId = credentialId
        self.domain = domain
        creationDate = Date(timeIntervalSince1970: TimeInterval(createTime))
        creationDateString = kRelativeDateFormatter.localizedString(for: creationDate, relativeTo: .now)
        self.deviceName = deviceName
        self.appVersion = appVersion
    }

    init(bridged: BridgedPasskey) {
        self.init(keyId: bridged.keyId,
                  rpId: bridged.rpId,
                  userName: bridged.userName,
                  userHandle: bridged.userHandle,
                  credentialId: bridged.credentialId,
                  domain: bridged.domain,
                  createTime: bridged.createTime,
                  deviceName: bridged.deviceName,
                  appVersion: bridged.appVersion)
    }
}
