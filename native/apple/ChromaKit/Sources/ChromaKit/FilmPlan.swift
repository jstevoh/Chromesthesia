import Foundation

/// Where a video is going. Each place wants its own shape and takes its own longest video
/// (PLAN.md, section 39, has where the numbers are from).
public enum FilmPlace: String, CaseIterable, Identifiable, Sendable {
  case tiktok = "TikTok", reels = "Instagram Reels", shorts = "YouTube Shorts", youtube = "YouTube", square = "Square", screen = "As on screen"
  public var id: String { rawValue }

  /// In seconds.
  public static let lengths = [10, 15, 30, 60, 120, 180, 300, 600, 1200, 1800, 3600]
  public var lengths: [Int] { Self.lengths.filter { $0 <= longest } }
  private var longest: Int {
    switch self {
    case .tiktok: 600 // it takes an hour, but not such a large file from a phone
    case .reels: 1200
    case .shorts: 180
    case .youtube, .square, .screen: 3600
    }
  }
  /// The longest offered that is no longer than what was asked for.
  public func nearest(_ seconds: Int) -> Int { lengths.last { $0 <= seconds } ?? lengths[0] }

  /// TikTok and Instagram show 1080 pixels across, whatever they are given.
  public var takes4K: Bool { self != .tiktok && self != .reels }

  /// The largest file it takes, where that is less than a video here could be. Not in TikTok's own words: its
  /// iPhone app is said to refuse more than 287 MB.
  var most: Int64? { self == .tiktok ? 270_000_000 : nil }

  /// What to know about a video of this length there.
  public func remark(_ seconds: Int) -> String? {
    switch self {
    case .reels where seconds > 180: "Instagram doesn’t suggest videos over 3 minutes to new people."
    case .youtube where seconds > 900: "YouTube takes videos over 15 minutes only from accounts with a confirmed phone number."
    default: nil
    }
  }
}

/// The size of a film, how good it is, and the room it needs.
public struct FilmPlan: Equatable, Sendable {
  public static let framesPerSecond = 30
  static let soundRate = 256_000

  public let width, height, seconds: Int
  /// Bits a second for the pictures, on average.
  public let pictureRate: Int

  /// `screen` is the shape of the picture on the screen, width over height.
  public init(for place: FilmPlace, seconds: Int, in4K: Bool = false, screen: Double = 1) {
    let short = in4K && place.takes4K ? 2160 : 1080, long = short * 16 / 9
    switch place {
    case .tiktok, .reels, .shorts: (width, height) = (short, long)
    case .youtube: (width, height) = (long, short)
    case .square: (width, height) = (short, short)
    case .screen:
      let other = Int(Double(long) * min(max(0.3, screen < 1 ? screen : 1 / screen), 1)) / 2 * 2
      (width, height) = screen < 1 ? (other, long) : (long, other)
    }
    self.seconds = seconds
    // 12 Mbit/s for 1080 by 1920 and 40 for 4K: YouTube asks for 8 and for 35 to 45.
    var rate = 12_000_000 * pow(Double(width * height) / 2_073_600, 0.87)
    if let most = place.most { rate = min(rate, Double(most) * 8 / Double(seconds) - Double(Self.soundRate)) }
    pictureRate = Int(rate)
  }
  init(width: Int, height: Int, seconds: Int, pictureRate: Int) {
    self.width = width
    self.height = height
    self.seconds = seconds
    self.pictureRate = pictureRate
  }

  public var shape: Double { Double(width) / Double(height) }
  /// The largest the file should be. The encoder needs less for a picture that hardly changes.
  public var bytes: Int64 { bytes(of: Double(seconds)) }
  func bytes(of seconds: Double) -> Int64 { Int64(Double(pictureRate + Self.soundRate) / 8 * seconds * 1.02) }

  // MARK: Parts

  // A film is made in parts, joined at the end. An app that is left loses the video encoder and with it the part it
  // was at, but no more.
  static let partSeconds = 10
  static let framesPerPart = partSeconds * framesPerSecond
  var frames: Int { seconds * Self.framesPerSecond }
  var parts: Int { (frames + Self.framesPerPart - 1) / Self.framesPerPart }
  func frames(in part: Int) -> Int { min(Self.framesPerPart, frames - part * Self.framesPerPart) }

  // MARK: Room

  /// Left free for the rest of the device.
  static let spare: Int64 = 200_000_000
  /// A file that can play while it is still being sent is written twice. Not worth it for a long one.
  var playsWhileSent: Bool { seconds <= 180 }
  /// The parts and the whole film are there at once for a moment.
  private var copies: Int64 { playsWhileSent ? 3 : 2 }

  /// Whether another part fits, and can still be joined, with `made` bytes of parts already on the disk.
  func hasRoom(for part: Double, free: Int64, made: Int64, spare: Int64 = spare) -> Bool { free >= (copies - 1) * made + copies * bytes(of: part) + spare }
  /// Whether the next part can be started. After the first, half of the spare room may be gone: a part can get larger than
  /// it should, and a film that was going on is not to stop at a place where its sound was not faded.
  func canStart(_ part: Int, free: Int64, made: Int64) -> Bool {
    hasRoom(for: Double(frames(in: part)) / Double(Self.framesPerSecond), free: free, made: made, spare: part == 0 ? Self.spare : Self.spare / 2)
  }
  /// Whether `part` is the last that is made: the film's own last, or the one after it would not fit.
  func isLast(_ part: Int, free: Int64, made: Int64) -> Bool {
    part == parts - 1 || !hasRoom(for: Double(frames(in: part) + frames(in: part + 1)) / Double(Self.framesPerSecond), free: free, made: made)
  }

  /// How many seconds of the film surely fit on a disk with this much free.
  public func fits(in free: Int64) -> Int {
    if hasRoom(for: Double(seconds), free: free, made: 0) { return seconds }
    let whole = Double(max(0, free - Self.spare)) / Double(copies * bytes(of: 1))
    return min(seconds, Int(whole) / Self.partSeconds * Self.partSeconds)
  }
}

/// How far a film is.
public struct FilmProgress: Equatable, Sendable {
  /// 0 to 1.
  public var done = 0.0
  /// Seconds still to go, once that can be told.
  public var left: Double?
  /// The app is out of sight and the encoder is not there.
  public var isWaiting = false
  public init() {}
}

/// Tells how long the rest will take from how long the last parts took, whatever happened in between.
struct FilmPace {
  private var last: [Double] = []
  /// Seconds of work for each second of film.
  mutating func took(_ work: Double, for film: Double) {
    last.append(work / film)
    if last.count > 4 { last.removeFirst() }
  }
  func left(_ film: Double) -> Double? { last.isEmpty ? nil : last.reduce(0, +) / Double(last.count) * film }
}
