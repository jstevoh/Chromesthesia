import SwiftUI

/// Landscape mode: how much of its path each point's loop takes in, and how much of the picture's detail is heard.
struct LandscapeControls: View {
  var body: some View {
    Section("Landscape") {
      Dial("Reach", "landscapeReach", 0.02...1, .percent)
      Dial("Smooth", "landscapeSmooth", 0...1, .percent)
    }
  }
}
