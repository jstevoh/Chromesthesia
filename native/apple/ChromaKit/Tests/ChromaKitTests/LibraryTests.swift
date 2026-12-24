import Foundation
import Testing
@testable import ChromaKit

/// iCloud as a device sees it: its own copy, which meets the others' when `meet` is called.
private final class PretendCloud: Cloud {
  var things: [String: Data] = [:]
  var keys: [String] { Array(things.keys) }
  func read(_ key: String) -> Data? { things[key] }
  func write(_ data: Data, _ key: String) { things[key] = data }
  func remove(_ key: String) { things[key] = nil }
}

@MainActor private final class Device {
  let folder = URL.temporaryDirectory.appending(path: "chroma-\(UUID().uuidString)")
  let cloud = PretendCloud()
  /// Seconds; devices' clocks may differ.
  var clock: Double
  private(set) lazy var library = open()
  init(clock: Double = 1000) { self.clock = clock }
  deinit { try? FileManager.default.removeItem(at: folder) }

  func open(cloud: Bool = true) -> Library { Library(folder: folder, cloud: cloud ? self.cloud : nil) { [unowned self] in clock += 1; return clock } }
  func restart() { library = open() }
  /// iCloud keeps one device's value for each key, whichever comes last, and tells the other.
  func sends(to other: Device) {
    other.cloud.things.merge(cloud.things) { $1 }
    other.library.sync()
  }
  var names: [String] { library.patches.map(\.name) }
}
private let one = Patch(name: "One", fields: ["bpm": 90]), two = Patch(name: "Two", fields: ["bpm": 120, "rack": NSNull()])

@MainActor @Test func keepsPatchesByName() throws {
  let phone = Device()
  #expect(try phone.library.save(one, as: "  Night\n Drive ").saved.name == "Night Drive")
  try phone.library.save(two, as: "")
  #expect(phone.names == ["My patch 1", "Night Drive"] && phone.library.nextName == "My patch 2")
  phone.restart()
  #expect(phone.names == ["My patch 1", "Night Drive"], "after the app was closed")
  let (saved, replaced) = try phone.library.save(two, as: "Night Drive")
  #expect(replaced?.fields["bpm"] as? Int == 90 && saved.fields["bpm"] as? Int == 120 && phone.names.count == 2)
  try phone.library.putBack(#require(replaced))
  #expect(phone.library.patches.first?.fields["bpm"] as? Int == 90, "a replaced patch comes back")
  let gone = phone.library.patches[0]
  try phone.library.delete(gone)
  #expect(phone.names == ["My patch 1"])
  try phone.library.putBack(gone)
  phone.restart()
  #expect(phone.names == ["Night Drive", "My patch 1"], "a deleted patch comes back")
  try phone.library.rename(phone.library.patches[0], to: "Day Drive")
  #expect(phone.names == ["Day Drive", "My patch 1"])
  #expect(try phone.library.saveBeside(two, as: "Day Drive").name == "My patch 1", "the same sound is there already")
  #expect(try phone.library.saveBeside(Patch(name: "", fields: ["bpm": 77]), as: "Day Drive").name == "Day Drive 2")
}

@MainActor @Test func aFullLibrarySaysSo() throws {
  let phone = Device()
  for patch in 0..<Library.most { try phone.library.save(Patch.shipped[patch % Patch.shipped.count], as: "Patch \(patch)") }
  #expect(throws: Library.Problem.full) { try phone.library.save(one, as: "One more") }
  #expect(throws: Never.self) { try phone.library.save(one, as: "Patch 7") }
  // iCloud holds 1 MB and 1,024 things for an app.
  let bytes = phone.cloud.things.values.reduce(0) { $0 + $1.count }
  print("\(Library.most) patches take \(bytes) bytes of iCloud's 1,048,576")
  #expect(bytes < 700_000 && phone.cloud.things.count <= 1024)
}

@MainActor @Test func devicesAgree() throws {
  let phone = Device(clock: 1000), mac = Device(clock: 5000) // the Mac's clock is ahead
  try phone.library.save(one, as: "One")
  try mac.library.save(two, as: "Two")
  phone.sends(to: mac)
  mac.sends(to: phone)
  #expect(Set(phone.names) == ["One", "Two"] && phone.names == mac.names)

  // Changed on the phone, whose clock is behind, after the Mac's change: the later change stays.
  try mac.library.save(one, as: "Two")
  mac.sends(to: phone)
  try phone.library.save(Patch(name: "", fields: ["bpm": 60]), as: "Two")
  phone.sends(to: mac)
  mac.sends(to: phone)
  for device in [phone, mac] { #expect(device.library.patches.first { $0.name == "Two" }?.fields["bpm"] as? Int == 60) }

  // Deleted on one while the other was away: it stays deleted, also after a restart.
  try mac.library.delete(#require(mac.library.patches.first { $0.name == "One" }))
  phone.sends(to: mac)
  #expect(mac.names == ["Two"], "the phone's old copy brought it back")
  mac.sends(to: phone)
  mac.sends(to: phone)
  phone.restart()
  #expect(phone.names == ["Two"])

  // The same name given on both, apart: both sounds stay.
  try phone.library.save(one, as: "Same")
  try mac.library.save(two, as: "Same")
  phone.sends(to: mac)
  mac.sends(to: phone)
  #expect(phone.names.filter { $0 == "Same" }.count == 2 && phone.names == mac.names)
}

@MainActor @Test func starsAgreeToo() {
  let phone = Device(), mac = Device()
  phone.library.setStar(true, "patch:First Light")
  mac.library.setStar(true, "patch:Wind Harp")
  phone.sends(to: mac)
  mac.sends(to: phone)
  #expect(phone.library.stars == ["patch:First Light", "patch:Wind Harp"] && mac.library.stars == phone.library.stars)
  mac.clock += 100
  mac.library.setStar(false, "patch:First Light")
  mac.sends(to: phone)
  phone.restart()
  #expect(phone.library.stars == ["patch:Wind Harp"])
}

@MainActor @Test func aDeviceWithoutICloudKeepsItsPatches() throws {
  let phone = Device(), alone = phone.open(cloud: false)
  try alone.save(one, as: "One")
  alone.setStar(true, "yours")
  #expect(phone.cloud.things.isEmpty)
  phone.restart() // now signed in: what was here goes up
  #expect(phone.names == ["One"] && phone.cloud.things.count == 2 && phone.library.stars == ["yours"])
}

@MainActor @Test func strangeThingsDoNoHarm() throws {
  let phone = Device()
  try phone.library.save(one, as: "One")
  phone.cloud.things["junk"] = Data([1, 2, 3])
  let id = UUID().uuidString
  phone.cloud.things["../../evil"] = PatchFile.packed(Data(#"{"id":"../../evil","changed":9e9,"version":1,"name":"x","data":{"bpm":90}}"#.utf8))
  phone.cloud.things[id] = PatchFile.packed(Data(#"{"id":"\#(id)","changed":9e9,"version":2,"name":"From the future","data":{}}"#.utf8))
  try Data("{".utf8).write(to: phone.folder.appending(path: "\(UUID().uuidString).json"))
  phone.library.sync()
  phone.restart()
  #expect(phone.names == ["One"])
  #expect(phone.cloud.things[id] != nil && FileManager.default.fileExists(atPath: phone.folder.appending(path: "\(id).json").path), "a newer version's patch is kept for it")
}

@MainActor @Test func marksOfDeletedPatchesDoNotPileUp() throws {
  let phone = Device()
  for _ in 0..<(Library.mostMarks + 30) { try phone.library.delete(phone.library.save(one, as: "Gone").saved) }
  phone.library.sync()
  #expect(phone.cloud.things.count == Library.mostMarks)
}
