//
// LoginUiModel.swift
// Proton Pass - Created on 23/09/2025.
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

import Core
import Foundation

let kAbsoluteFormatStyle = Date.FormatStyle.dateTime
    .day(.twoDigits)
    .month(.abbreviated)
    .year(.extended())
    .hour(.twoDigits(amPM: .omitted))
    .minute(.twoDigits)

// swiftlint:disable:next modifier_order
private nonisolated(unsafe) let kRelativeDateFormatter = RelativeDateTimeFormatter()

struct LoginUiModel: Identifiable, Equatable {
    let id: String
    let itemId: String
    let shareId: String
    let title: String
    let emailOrUsername: String
    /// Match score with the current website URL (0 means no match)
    let matchScore: Int
    let twoFaEnabled: Bool
    let shared: Bool
    let creationDate: Date
    let creationDateString: String
    let creationRelativeDateString: String?
    let modificationDate: Date
    let modificationDateString: String
    let modificationRelativeDateString: String?
    let lastAutofilledDate: Date?
    let lastAutofilledDateString: String?
    let lastAutofilledRelativeDateString: String?
    let passkeys: [PasskeyUiModel]

    var matched: Bool {
        matchScore > 0
    }

    init(itemId: String,
         shareId: String,
         title: String,
         emailOrUsername: String,
         matchScore: Int,
         twoFaEnabled: Bool,
         shared: Bool,
         creationDate: Date,
         modificationDate: Date,
         lastAutofilledDate: Date?,
         passkeys: [PasskeyUiModel]) {
        self.itemId = itemId
        self.shareId = shareId
        self.id = shareId + "::" + itemId
        self.title = title
        self.emailOrUsername = emailOrUsername
        self.matchScore = matchScore
        self.twoFaEnabled = twoFaEnabled
        self.shared = shared

        self.creationDate = creationDate
        creationDateString = creationDate.formatted(kAbsoluteFormatStyle)
        creationRelativeDateString = kRelativeDateFormatter.string(for: creationDate)

        self.modificationDate = modificationDate
        modificationDateString = modificationDate.formatted(kAbsoluteFormatStyle)
        modificationRelativeDateString = kRelativeDateFormatter.string(for: modificationDate)

        self.lastAutofilledDate = lastAutofilledDate
        lastAutofilledDateString = lastAutofilledDate?.formatted(kAbsoluteFormatStyle)
        lastAutofilledRelativeDateString = kRelativeDateFormatter.string(for: lastAutofilledDate)

        self.passkeys = passkeys
    }

    var sortableLastAutofilledDate: Date {
        lastAutofilledDate ?? .init(timeIntervalSince1970: 0)
    }

    func match(_ searchTerm: String) -> Bool {
        guard !searchTerm.isEmpty else {
            return true
        }
        let searchTerm = searchTerm.lowercased()
        return title.lowercased().contains(searchTerm) || emailOrUsername.lowercased().contains(searchTerm)
    }
}

extension LoginUiModel {
    init(bridged: BridgedLogin, matchScore: Int) {
        self.init(itemId: bridged.itemId,
                  shareId: bridged.shareId,
                  title: bridged.title,
                  emailOrUsername: bridged.emailOrUsername,
                  matchScore: matchScore,
                  twoFaEnabled: bridged.hasTotp,
                  shared: bridged.shared,
                  creationDate: Date(timeIntervalSince1970: TimeInterval(bridged.createTime)),
                  modificationDate: Date(timeIntervalSince1970: TimeInterval(bridged.modifyTime)),
                  lastAutofilledDate: bridged.lastUseTime > 0 ?
                  Date(timeIntervalSince1970: TimeInterval(bridged.lastUseTime)) : nil,
                  passkeys: bridged.passkeys.map { PasskeyUiModel(bridged: $0) })
    }
}
