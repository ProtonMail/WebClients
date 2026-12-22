import DesignSystem
import FactoryKit
import SwiftUI

struct HostStatusView: View {
    @State private var status: Status = .checking
    private let openHostApp = resolve(\UseCaseContainer.openHostApp)
    private let hostAppBridge = resolve(\ContextContainer.hostAppBridge)
    let onUnlocked: @MainActor (HostAppState) async -> Void
    let onClose: () -> Void

    enum Status: Equatable {
        case checking
        case notRunning
        case locked
        case error(any Error)

        var subtitle: LocalizedStringKey? {
            switch self {
            case .checking, .error:
                nil

            case .notRunning:
                "Please open Proton Pass to use Proton Pass AutoFill extension."

            case .locked:
                "Please unlock Proton Pass to use Proton Pass AutoFill extension."
            }
        }

        var isLocked: Bool {
            if case .locked = self {
                true
            } else {
                false
            }
        }

        static func == (lhs: Self, rhs: Self) -> Bool {
            switch (lhs, rhs) {
            case (.checking, .checking), (.locked, .locked), (.notRunning, .notRunning):
                true

            case let (.error(lError), .error(rError)):
                lError.localizedDescription == rError.localizedDescription

            default:
                false
            }
        }
    }

    var body: some View {
        VStack(alignment: .center, spacing: 0) {
            switch status {
            case .checking:
                ProgressView()
                    .controlSize(.large)
                    .padding(.bottom, 4)

            case .locked, .notRunning:
                HStack {
                    ZStack(alignment: .bottomTrailing) {
                        PassIcon.passLogo
                            .resizable()
                            .scaledToFit()
                            .frame(width: 32, height: 32)
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                        if status.isLocked {
                            Image(systemName: "lock.fill")
                                .resizable()
                                .scaledToFit()
                                .frame(width: 12)
                                .foregroundStyle(.black)
                                .background {
                                    Image(systemName: "lock.fill")
                                        .resizable()
                                        .scaledToFit()
                                        .frame(width: 12)
                                        .scaleEffect(1.2)
                                        .foregroundStyle(.white)
                                }
                                .offset(x: 2, y: 2)
                        }
                    }

                    VStack(alignment: .leading) {
                        Text(verbatim: "Proton Pass")
                        if let subtitle = status.subtitle {
                            Text(subtitle)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                }
                .padding()

            case let .error(error):
                Text(verbatim: error.localizedDescription)
            }

            Divider()

            HStack {
                Button("Close", action: onClose)
                Spacer()
                Button("Open Proton Pass") {
                    openHostApp()
                }
                .buttonStyle(.borderedProminent)
            }
            .padding()
        }
        .frame(width: 450)
        .animation(.default, value: status)
        .task { await pollStatus() }
    }
}

private extension HostStatusView {
    func pollStatus() async {
        while !Task.isCancelled {
            do {
                let state = try await hostAppBridge.getHostState()
                if !state.isRunning {
                    status = .notRunning
                } else if !state.isUnlocked {
                    status = .locked
                } else {
                    await onUnlocked(state)
                    return
                }
            } catch {
                status = .error(error)
            }
            try? await Task.sleep(for: .seconds(2))
        }
    }
}
