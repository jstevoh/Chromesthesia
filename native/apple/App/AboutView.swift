import ChromaKit
import SwiftUI

/// What the app is and which version, the privacy policy and support, and the notices of other people's work in it.
struct AboutView: View {
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      Form {
        Group {
          Section {
            VStack(alignment: .leading, spacing: 6) {
              Text("Chromesthesia").font(.title2.bold())
              Text("Points of light move over a picture, and the colour under each one is a sound.")
              Text(version).font(.callout).foregroundStyle(.secondary).accessibilityIdentifier("version")
            }
          }
          Section {
            link("Privacy Policy", "hand.raised", "https://chromesthesia.web.app/privacy.html").accessibilityIdentifier("privacy")
            link("Support", "questionmark.circle", "https://chromesthesia.web.app/support.html").accessibilityIdentifier("support")
            link("Chromesthesia on the Web", "globe", "https://chromesthesia.web.app/")
          } footer: { Text("Your pictures and what the camera sees stay on this device.") }
          Section {
            NavigationLink { Notices() } label: { Label("Other People’s Work", systemImage: "doc.text") }.accessibilityIdentifier("notices")
          } footer: { Text("Parts of the sound engine follow open source code. Its licences are here.") }
        }
        .listRowBackground(Color.row)
      }
      .formStyle(.grouped).scrollContentBackground(.hidden).background(Color.panel)
      .navigationTitle("About")
      #if os(iOS)
      .navigationBarTitleDisplayMode(.inline)
      #endif
      .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() }.accessibilityIdentifier("about-done") } }
    }
    .tint(.lilac)
    #if os(macOS)
    .frame(width: 460, height: 480)
    #else
    .presentationBackground(Color.panel)
    #endif
  }

  private var version: String {
    let info = Bundle.main.infoDictionary ?? [:]
    return "Version \(info["CFBundleShortVersionString"] as? String ?? "?") (\(info["CFBundleVersion"] as? String ?? "?"))"
  }
  @ViewBuilder private func link(_ name: String, _ icon: String, _ page: String) -> some View {
    if let url = URL(string: page) { Link(destination: url) { Label(name, systemImage: icon) } }
  }
}

private struct Notices: View {
  var body: some View {
    ScrollView {
      Text(verbatim: OtherWork.text).font(.footnote).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading).padding(20)
        .accessibilityIdentifier("notices-text")
    }
    .background(Color.panel).navigationTitle("Other People’s Work")
  }
}
