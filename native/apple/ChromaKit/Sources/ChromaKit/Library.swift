import Foundation
import Observation

/// Somewhere that the person's other devices can read: iCloud in the app, a stand-in in the tests.
public protocol Cloud {
  var keys: [String] { get }
  func read(_ key: String) -> Data?
  func write(_ data: Data, _ key: String)
  func remove(_ key: String)
}

/// The patches a person saved, and the ones with a star: a folder on this device, with a copy
/// in the cloud. Each patch is a file of its own, a patch file with two things more: its id
/// and when it changed. Devices agree by the newest change of each patch, whatever order the
/// changes arrive in; a deleted one leaves a mark behind, so that no device brings it back.
/// Two patches made apart with the same name both stay.
@MainActor @Observable
public final class Library {
  public enum Problem: Error, Equatable {
    case full, disk(String)
    public var words: String {
      switch self {
      case .full: "There is room for \(Library.most) patches. Delete one first."
      case .disk(let why): "It could not be saved: \(why)"
      }
    }
  }
  public nonisolated static let most = 200
  /// Marks of deleted patches to keep. iCloud holds 1,024 things for an app.
  static let mostMarks = 400

  /// The newest first.
  public private(set) var patches: [Patch] = []
  /// Ids of patches with a star.
  public private(set) var stars: Set<String> = []

  private typealias Entry = [String: Any]
  private struct Star: Codable, Equatable { var on: Bool, changed: Double }

  @ObservationIgnored private var entries: [String: Entry] = [:]
  @ObservationIgnored private var starred: [String: Star] = [:]
  @ObservationIgnored private let folder: URL
  @ObservationIgnored private let cloud: (any Cloud)?
  @ObservationIgnored private let now: () -> Double
  private static let starsKey = "stars"

  public init(folder: URL, cloud: (any Cloud)? = nil, now: @escaping () -> Double = { Date().timeIntervalSince1970 }) {
    self.folder = folder
    self.cloud = cloud
    self.now = now
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    for file in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] {
      guard let data = try? Data(contentsOf: file) else { continue }
      if file.lastPathComponent == "\(Self.starsKey).json" { starred = Self.stars(data) }
      else if let entry = Self.entry(data), let id = Self.id(entry), "\(id).json" == file.lastPathComponent { entries[id] = entry }
    }
    sync()
  }

  // MARK: Saving

  /// Saves under a name, over a patch of the same name. `replaced` is the one that was there.
  @discardableResult
  public func save(_ patch: Patch, as name: String) throws(Problem) -> (saved: Patch, replaced: Patch?) {
    let clean = PatchFile.clean(name), name = clean.isEmpty ? nextName : clean
    let old = patches.first { $0.id == patch.id && $0.name == name } ?? patches.first { $0.name == name }
    if old == nil && patches.count >= Self.most { throw .full }
    return (try keep(Patch(id: old?.id ?? UUID().uuidString, name: name, fields: patch.fields)), old)
  }

  /// Saves beside what is there, under a name nothing has yet, unless the same sound is there already.
  @discardableResult
  public func saveBeside(_ patch: Patch, as name: String) throws(Problem) -> Patch {
    if let same = patches.first(where: { NSDictionary(dictionary: $0.fields).isEqual(to: patch.fields) }) { return same }
    let clean = PatchFile.clean(name)
    var free = clean, n = 2
    while patches.contains(where: { $0.name == free }) { free = "\(clean) \(n)"; n += 1 }
    return try save(patch, as: free).saved
  }

  /// "My patch 1", or the next number that is free.
  public var nextName: String {
    var n = 1
    while patches.contains(where: { $0.name == "My patch \(n)" }) { n += 1 }
    return "My patch \(n)"
  }

  @discardableResult
  public func rename(_ patch: Patch, to name: String) throws(Problem) -> Patch {
    let clean = PatchFile.clean(name)
    return clean.isEmpty || clean == patch.name ? patch : try keep(Patch(id: patch.id, name: clean, fields: patch.fields))
  }

  public func delete(_ patch: Patch) throws(Problem) {
    try put(["id": patch.id, "changed": time(after: patch.id), "deleted": true], patch.id)
    refresh()
  }

  /// Puts back a patch as it was: one deleted, replaced or renamed.
  @discardableResult
  public func putBack(_ patch: Patch) throws(Problem) -> Patch { try keep(patch) }

  public func setStar(_ on: Bool, _ id: String) {
    starred[id] = Star(on: on, changed: max(now(), (starred[id]?.changed ?? 0) + 0.001))
    stars = Set(starred.filter(\.value.on).keys)
    if let data = try? JSONEncoder().encode(starred) {
      try? data.write(to: file(Self.starsKey), options: .atomic)
      cloud?.write(data, Self.starsKey)
    }
  }

  private func keep(_ patch: Patch) throws(Problem) -> Patch {
    let entry: Entry = ["app": "chromesthesia", "version": PatchFormat.web.version, "id": patch.id, "changed": time(after: patch.id), "name": patch.name, "data": patch.fields]
    try put(entry, patch.id)
    refresh()
    return patches.first { $0.id == patch.id } ?? patch
  }

  /// Now, and later than the last change even if this device's clock is behind the other's.
  private func time(after id: String) -> Double { max(now(), Self.changed(entries[id]) + 0.001) }

  private func put(_ entry: Entry, _ id: String) throws(Problem) {
    do { try write(entry, id) } catch { throw .disk(error.localizedDescription) }
    entries[id] = entry
    send(entry, id)
  }
  private func write(_ entry: Entry, _ id: String) throws { try JSONSerialization.data(withJSONObject: entry).write(to: file(id), options: .atomic) }
  private func send(_ entry: Entry, _ id: String) {
    guard let cloud, let json = try? JSONSerialization.data(withJSONObject: entry), let packed = PatchFile.packed(json) else { return }
    cloud.write(packed, id)
  }
  private func file(_ name: String) -> URL { folder.appending(path: "\(name).json") }

  // MARK: Agreeing with the other devices

  /// Takes what is newer in the cloud and sends what is newer here. Call it when the cloud
  /// says that something changed.
  public func sync() {
    if let cloud {
      var there: [String: Double] = [:]
      for key in cloud.keys where key != Self.starsKey {
        guard let json = cloud.read(key).flatMap(PatchFile.unpacked), let entry = Self.entry(json), Self.id(entry) == key else { continue }
        there[key] = Self.changed(entry)
        if Self.changed(entry) > Self.changed(entries[key]) {
          entries[key] = entry
          try? write(entry, key)
        }
      }
      for (id, entry) in entries where Self.changed(entry) > there[id] ?? 0 { send(entry, id) }
      let theirs = cloud.read(Self.starsKey).map(Self.stars) ?? [:], all = starred.merging(theirs) { $0.changed >= $1.changed ? $0 : $1 }
      if all != starred || all != theirs, let data = try? JSONEncoder().encode(all) {
        if all != starred { try? data.write(to: file(Self.starsKey), options: .atomic) }
        if all != theirs { cloud.write(data, Self.starsKey) }
        starred = all
      }
    }
    let marks = entries.filter { $0.value["deleted"] != nil }.sorted { Self.changed($0.value) > Self.changed($1.value) }
    for (id, _) in marks.dropFirst(Self.mostMarks) {
      entries[id] = nil
      try? FileManager.default.removeItem(at: file(id))
      cloud?.remove(id)
    }
    stars = Set(starred.filter(\.value.on).keys)
    refresh()
  }

  /// One from a newer version of the app is kept, and shown once this one is updated.
  private func refresh() {
    patches = entries.values.sorted { Self.changed($0) > Self.changed($1) }.compactMap { entry in
      guard let id = Self.id(entry), (entry["version"] as? NSNumber)?.intValue == PatchFormat.web.version, let name = entry["name"] as? String, let fields = entry["data"] as? [String: Any] else { return nil }
      let day = Date(timeIntervalSince1970: Self.changed(entry)).formatted(date: .abbreviated, time: .shortened)
      return Patch(id: id, name: name, about: "Saved \(day)", fields: fields)
    }
  }

  private static func entry(_ json: Data) -> Entry? { (OutsideJSON.read(json) as? Entry).flatMap { OutsideJSON.canBeWritten($0) ? $0 : nil } }
  private static func changed(_ entry: Entry?) -> Double { (entry?["changed"] as? NSNumber)?.doubleValue ?? 0 }
  /// A UUID and nothing else: it is also the name of a file.
  private static func id(_ entry: Entry) -> String? { (entry["id"] as? String).flatMap { UUID(uuidString: $0)?.uuidString == $0 ? $0 : nil } }
  private static func stars(_ data: Data) -> [String: Star] { (try? JSONDecoder().decode([String: Star].self, from: data)) ?? [:] }
}
