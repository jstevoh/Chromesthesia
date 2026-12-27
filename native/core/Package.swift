// swift-tools-version:6.0
import PackageDescription

// Always optimised, as `npm run check:native-sound` measures it. A debug build otherwise plays
// First Light on two to three times the processor, and a busy simulator falls behind its tests.
// Xcode and Swift leave C++'s asserts in a release build unless they are told: there one would end
// the app, or the host a plug-in plays in. The checks build with them.
let package = Package(
  name: "ChromaCore",
  platforms: [.iOS(.v18), .macOS(.v15)],
  products: [.library(name: "ChromaCore", targets: ["ChromaCore"])],
  targets: [.target(name: "ChromaCore", path: ".", exclude: ["tools", "CMakeLists.txt"], sources: ["src"], publicHeadersPath: "include",
                    cxxSettings: [.unsafeFlags(["-O3"]), .define("NDEBUG", .when(configuration: .release))])],
  cxxLanguageStandard: .cxx20
)
