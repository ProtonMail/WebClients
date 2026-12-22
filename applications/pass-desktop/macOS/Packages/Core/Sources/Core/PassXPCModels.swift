//
// PassXPCModels.swift
// Proton Pass - Created on 06/05/2026.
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

/// Wire-format passkey delivered by the Electron host to the AutoFill extension via XPC.
public struct BridgedPasskey: Decodable, Sendable, Hashable, Identifiable {
    public var id: String {
        keyId
    }

    public let keyId: String
    public let rpId: String
    public let userName: String
    /// Base64
    public let userHandle: String
    /// Base64
    public let credentialId: String
    public let domain: String
    public let createTime: Int
    public let deviceName: String
    public let appVersion: String

    public init(keyId: String,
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
        self.createTime = createTime
        self.deviceName = deviceName
        self.appVersion = appVersion
    }
}

/// Wire-format login delivered by the Electron host to the AutoFill extension via XPC.
public struct BridgedLogin: Decodable, Sendable, Hashable {
    public let shareId: String
    public let itemId: String
    public let title: String
    public let emailOrUsername: String
    public let hasTotp: Bool
    public let shared: Bool
    public let autofillUrls: [BridgedAutofillUrl]
    public let passkeys: [BridgedPasskey]
    public let createTime: Int
    public let modifyTime: Int
    public let lastUseTime: Int

    public var id: String {
        shareId + "::" + itemId
    }

    /// URLs indexed in the system credential store (QuickType). It only does domain matching,
    /// so stricter rules and `Never` stay out. An unknown mode keeps domain matching.
    public var quickTypeUrls: [String] {
        autofillUrls.filter { ($0.knownMode ?? .default) == .default }.map(\.url)
    }
}

/// Mirrors the protobuf `AutofillUrl`. `mode` stays an `Int` so a mode this build
/// does not know still decodes instead of failing the whole login list.
public struct BridgedAutofillUrl: Decodable, Sendable, Hashable {
    public let url: String
    public let mode: Int

    public init(url: String, mode: Int) {
        self.url = url
        self.mode = mode
    }

    /// `nil` for a mode this build does not know
    public var knownMode: Mode? {
        Mode(rawValue: mode)
    }

    /// Protobuf `AutofillUrl.Mode`, the only place its numbers are written
    public enum Mode: Int, Sendable, CaseIterable {
        case `default` = 0
        case exact = 1
        case never = 2
        case startWith = 3
        case pattern = 4
        case regularExpression = 5
        case exactPath = 6
    }
}

public struct BridgedCredentials: Decodable, Sendable, Hashable {
    public let password: String
    public let totpUri: String
    public let passkeys: [Passkey]
    public let hasAdvancedUrlRule: Bool

    public struct Passkey: Decodable, Sendable, Hashable {
        public let keyId: String
        public let rpId: String
        public let userName: String
        /// Base64
        public let userHandle: String
        /// Base64
        public let credentialId: String
        /// Base64
        public let content: String
    }
}

public struct Passkey: Encodable, Sendable, Hashable {
    public let keyId: String
    public let content: String
    public let domain: String
    public let rpId: String
    public let rpName: String
    public let userName: String
    public let userDisplayName: String
    public let userId: String
    public let credentialId: String
    public let userHandle: String

    public init(keyId: String,
                content: String,
                domain: String,
                rpId: String,
                rpName: String,
                userName: String,
                userDisplayName: String,
                userId: String,
                credentialId: String,
                userHandle: String) {
        self.keyId = keyId
        self.content = content
        self.domain = domain
        self.rpId = rpId
        self.rpName = rpName
        self.userName = userName
        self.userDisplayName = userDisplayName
        self.userId = userId
        self.credentialId = credentialId
        self.userHandle = userHandle
    }
}
