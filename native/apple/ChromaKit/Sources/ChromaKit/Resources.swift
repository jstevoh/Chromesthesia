import Foundation

/// Where the kit's own files are (patches.json and the others).
///
/// Built by Xcode, `Bundle.module` finds them. Built by `swift build` and packed into an app by hand,
/// as ChromaGlass's Mac app is, it looks beside the app's Contents folder and where the program was
/// built, never in Contents/Resources, and stops the whole app when neither is there. So an app's
/// Resources are looked at first, and `Bundle.module` is only touched when they are not there.
let kitFiles: Bundle = packedFiles(in: Bundle.main.resourceURL) ?? Bundle.module

/// The kit's files as an app packs them, or nil when this folder has none.
func packedFiles(in resources: URL?) -> Bundle? {
  guard let inside = resources?.appendingPathComponent("ChromaKit_ChromaKit.bundle"),
        FileManager.default.fileExists(atPath: inside.path) else { return nil }
  return Bundle(url: inside)
}
