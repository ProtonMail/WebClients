import Foundation
import os

enum Log {
    static let debugEnabled = false

    private static let logger = Logger(subsystem: "me.proton.pass.electron", category: "PassBridge")

    static func debug(_ message: @autoclosure () -> String) {
        if debugEnabled {
            let text = message()
            logger.debug("\(text, privacy: .public)")
        }
    }
}
