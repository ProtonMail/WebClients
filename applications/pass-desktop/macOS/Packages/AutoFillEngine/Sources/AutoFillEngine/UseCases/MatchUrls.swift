//
// MatchUrls.swift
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


import Core
import Foundation
@preconcurrency import PassRustCore

protocol MatchUrlsUseCase: Sendable {
    /// Returns the match scores keyed by `BridgedLogin.id` of the logins whose rules match `url`,
    /// unmatched logins are left out
    func callAsFunction(_ url: URL, with logins: [BridgedLogin]) -> [String: Int]
}

struct MatchUrls: MatchUrlsUseCase {
    private let urlMatcher: any UrlMatcherProtocol

    init(urlMatcher: any UrlMatcherProtocol = UrlMatcher()) {
        self.urlMatcher = urlMatcher
    }

    func callAsFunction(_ url: URL, with logins: [BridgedLogin]) -> [String: Int] {
        let candidates = logins.map { login in
            UrlMatchingCandidate(itemId: login.itemId,
                                 shareId: login.shareId,
                                 urlMode: login.autofillUrls.map { .init(url: $0.url, mode: .init($0.knownMode)) })
        }
        let results = urlMatcher.matchUrls(url: url.absoluteString, candidates: candidates, privateDomains: nil)
        return Dictionary(results.map { ($0.shareId + "::" + $0.itemId, Int($0.score)) }, uniquingKeysWith: max)
    }
}

private extension AutofillUrlMode {
    init(_ mode: BridgedAutofillUrl.Mode?) {
        switch mode {
        case .exact: self = .exact
        case .never: self = .never
        case .startWith: self = .startWith
        case .pattern: self = .pattern
        case .regularExpression: self = .regularExpression
        case .exactPath: self = .exactPath
        // A rule this build cannot read keeps domain matching, like `BridgedLogin.quickTypeUrls`
        case .default, nil: self = .default
        }
    }
}
