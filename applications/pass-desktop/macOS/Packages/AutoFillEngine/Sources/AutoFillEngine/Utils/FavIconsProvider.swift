//
// FavIconsProvider.swift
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

import Foundation

private enum CacheResult {
    case hit(Data?)
    case missed
}

protocol FavIconsProviderProtocol {
    func getFavIcon(combinedId: String) async -> Data?
}

actor FavIconsProvider: FavIconsProviderProtocol {
    private var cachedIcons: [String: Data?] = [:]
    let bridge: any HostAppBridgeProtocol

    init(bridge: any HostAppBridgeProtocol) {
        self.bridge = bridge
    }

    func getFavIcon(combinedId: String) async -> Data? {
        let cacheResult = getFromCache(combinedId: combinedId)
        switch cacheResult {
        case let .hit(data):
            return data

        case .missed:
            return await requestAndCache(combinedId: combinedId)
        }
    }
}

private extension FavIconsProvider {
    func getFromCache(combinedId: String) -> CacheResult {
        guard let data = cachedIcons[combinedId] else {
            return .missed
        }
        return .hit(data)
    }

    func requestAndCache(combinedId: String) async -> Data? {
        var data: Data?
        let components = combinedId.components(separatedBy: "::")
        if components.count == 2,
           let shareId = components.first,
           let itemId = components.last {
            data = try? await bridge.getFavIcon(shareId: shareId, itemId: itemId)
        }
        cachedIcons[combinedId] = data
        return data
    }
}
