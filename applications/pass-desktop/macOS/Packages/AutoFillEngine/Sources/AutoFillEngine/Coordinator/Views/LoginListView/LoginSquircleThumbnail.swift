//
// LoginSquircleThumbnail.swift
// Proton Pass - Created on 22/05/2026.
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

import DesignSystem
import FactoryKit
import SwiftUI

struct LoginSquircleThumbnail: View {
    private let provider = resolve(\ContextContainer.favIconsProvider)
    @State private var thumbnailData: SquircleThumbnailData
    let login: LoginUiModel

    init(login: LoginUiModel) {
        _thumbnailData = .init(wrappedValue: .initials(login.title.initials()))
        self.login = login
    }

    var body: some View {
        SquircleThumbnail(data: thumbnailData,
                          tintColor: PassColor.interactionNormMinor2,
                          backgroundColor: PassColor.interactionNormMajor2)
            .task {
                if let data = await provider.getFavIcon(combinedId: login.id),
                   let image = Image(data: data) {
                    thumbnailData = .icon(image)
                }
            }
    }
}
