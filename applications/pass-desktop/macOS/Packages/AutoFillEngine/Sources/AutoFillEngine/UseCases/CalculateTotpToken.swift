//
// CalculateTotpToken.swift
// Proton Pass - Created on 07/05/2026.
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

import Foundation
import PassRustCore

protocol CalculateTotpTokenUseCase: Sendable {
    func callAsFunction(uri: String, currentDate: Date) throws -> String
}

struct CalculateTotpToken: CalculateTotpTokenUseCase {
    let generator: any TotpTokenGeneratorProtocol

    init(generator: any TotpTokenGeneratorProtocol = TotpTokenGenerator()) {
        self.generator = generator
    }

    func callAsFunction(uri: String, currentDate: Date) throws -> String {
        let currentTime = UInt64(currentDate.timeIntervalSince1970)
        let result = try generator.generateToken(uri: uri, currentTime: currentTime)
        return result.token
    }
}
