//
// PasskeySelectionView.swift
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

import SwiftUI

private enum ColumnWidth {
    static let passkeyMin: CGFloat = 160
    static let passkeyIdeal: CGFloat = 200
    static let metaMin: CGFloat = 120
    static let metaMax: CGFloat = 180
}

struct PasskeySelectionView: View {
    let login: LoginUiModel
    let relyingPartyId: String
    let onSelect: (PasskeyUiModel) -> Void
    let onCancel: () -> Void

    @State private var selectedKeyId: PasskeyUiModel.ID?

    private var passkeys: [PasskeyUiModel] {
        login.passkeys.filter { $0.rpId == relyingPartyId }
    }

    var body: some View {
        VStack(spacing: 0) {
            VStack(alignment: .leading) {
                Text("Passkey sign-in", bundle: .module)
                    .font(.headline)
                Text("Choose a saved passkey to sign-in to \(relyingPartyId)", bundle: .module)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()

            Table(of: PasskeyUiModel.self,
                  selection: $selectedKeyId,
                  columns: {
                      TableColumn("Passkey") { passkey in
                          VStack(alignment: .leading, spacing: 0) {
                              Text(verbatim: passkey.domain)
                              Text(verbatim: passkey.userName)
                                  .font(.callout)
                                  .foregroundStyle(.secondary)
                          }
                          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                          .contentShape(.rect)
                      }
                      .width(min: ColumnWidth.passkeyMin, ideal: ColumnWidth.passkeyIdeal)

                      TableColumn("Date Created") { passkey in
                          Text(verbatim: passkey.creationDateString)
                              .foregroundStyle(.secondary)
                              .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                              .contentShape(.rect)
                      }
                      .width(min: ColumnWidth.metaMin, max: ColumnWidth.metaMax)

                      TableColumn("Device") { passkey in
                          Text(verbatim: passkey.deviceName)
                              .foregroundStyle(.secondary)
                              .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                              .contentShape(.rect)
                      }
                      .width(min: ColumnWidth.metaMin, max: ColumnWidth.metaMax)

                      TableColumn("Pass Version") { passkey in
                          Text(verbatim: passkey.appVersion)
                              .foregroundStyle(.secondary)
                              .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                              .contentShape(.rect)
                      }
                      .width(min: ColumnWidth.metaMin, max: ColumnWidth.metaMax)
                  },
                  rows: {
                      ForEach(passkeys) {
                          TableRow($0)
                      }
                  })
                  .onChange(of: selectedKeyId) { _, newId in
                      guard let newId,
                            let passkey = passkeys.first(where: { $0.id == newId }) else { return }
                      onSelect(passkey)
                  }

            Divider()

            HStack {
                Spacer()
                Button(action: onCancel) {
                    Text("Cancel", bundle: .module)
                }
            }
            .padding()
        }
        .frame(width: 680, height: 300)
    }
}

#Preview {
    let passkeys: [PasskeyUiModel] = [
        .init(keyId: "abc123def456",
              rpId: "example.com",
              userName: "john@example.com",
              userHandle: "",
              credentialId: "",
              domain: "example.com",
              createTime: 1_748_908_800,
              deviceName: "MacBook Pro",
              appVersion: "1.23.0"),
        .init(keyId: "xyz789uvw012",
              rpId: "example.com",
              userName: "john.doe",
              userHandle: "",
              credentialId: "",
              domain: "example.com",
              createTime: 1_746_230_400,
              deviceName: "iPhone 16",
              appVersion: "1.21.0"),
        .init(keyId: "qrs345tuv678",
              rpId: "example.com",
              userName: "j.doe@work.com",
              userHandle: "",
              credentialId: "",
              domain: "example.com",
              createTime: 1_743_552_000,
              deviceName: "iPad Pro",
              appVersion: "1.19.2")
    ]

    let login = LoginUiModel(itemId: "item1",
                             shareId: "share1",
                             title: "Example",
                             emailOrUsername: "john@example.com",
                             matchScore: 1,
                             twoFaEnabled: false,
                             shared: false,
                             creationDate: .now,
                             modificationDate: .now,
                             lastAutofilledDate: nil,
                             passkeys: passkeys)
    PasskeySelectionView(login: login, relyingPartyId: "example.com", onSelect: { _ in }, onCancel: {})
}
