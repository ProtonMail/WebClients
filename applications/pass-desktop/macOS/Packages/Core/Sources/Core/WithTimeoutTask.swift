//
// WithTimeoutTask.swift
// Proton Pass - Created on 02/06/2026.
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

public enum AsyncError: Error {
    case timedOut
}

public func withTimeout<T: Sendable>(seconds: TimeInterval,
                                     operation: @escaping @Sendable () async throws -> T) async throws -> T {
    try await withThrowingTaskGroup(of: T.self) { group in
        // 1. Start the actual work
        group.addTask {
            try await operation()
        }

        // 2. Start the timeout clock
        group.addTask {
            try await Task.sleep(for: .seconds(seconds))
            throw AsyncError.timedOut
        }

        do {
            // Wait for whichever finishes first (the work or the timeout)
            guard let result = try await group.next() else {
                throw AsyncError.timedOut
            }

            // Cancel the other running child task (e.g., stop the timer if work won)
            group.cancelAll()
            return result
        } catch {
            // If the timeout task threw AsyncError.timedOut,
            // this cancels the actual work task automatically.
            group.cancelAll()
            throw error
        }
    }
}
