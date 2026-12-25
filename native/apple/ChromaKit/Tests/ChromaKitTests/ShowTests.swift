import Foundation
import Testing
@testable import ChromaKit

@Suite struct ShowTests {
  @Test func aPhoneKeepsTheWallsPictureAboveItsControls() {
    let phone = CGSize(width: 402, height: 874), place = ShowPlace.besideControls(shape: 16 / 9, in: phone)
    #expect(abs(place.width / place.height - 16 / 9) < 1e-9)
    #expect(place.width == 402)
    #expect(place.minY > 59, "it lies under the clock")
    #expect(place.maxY < 437, "a sheet of half the screen covers it")
  }
  @Test func thePictureIsAsLargeAsItCanBe() {
    for (w, h) in [(1366.0, 1024.0), (874, 402), (744, 1133), (1180, 760), (300, 300)] {
      for shape in [16.0 / 9, 4.0 / 3, 9.0 / 16, 1, 2.39] {
        for place in [ShowPlace.fit(shape: shape, in: CGSize(width: w, height: h)), ShowPlace.besideControls(shape: shape, in: CGSize(width: w, height: h))] {
          #expect(abs(place.width / place.height - shape) < 1e-9)
          #expect(abs(place.width - w) < 1e-9 || abs(place.height - h) < 1e-9)
          #expect(place.minX >= -1e-9 && place.minY >= -1e-9 && place.maxX <= w + 1e-9 && place.maxY <= h + 1e-9)
        }
      }
    }
  }
  @Test func aWallThatIsNotThereYetHasNoShape() {
    let space = CGSize(width: 402, height: 874)
    for shape in [0, -1, Double.nan, .infinity] { #expect(ShowPlace.fit(shape: shape, in: space) == CGRect(origin: .zero, size: space)) }
    #expect(ShowPlace.fit(shape: 1.5, in: .zero).size == .zero)
  }
  /// A point covers the same part of the wall as of a phone held upright.
  @Test func pointsGrowWithTheWall() {
    #expect(abs(ShowPlace.scale(of: CGSize(width: 1920, height: 1080)) - 1080.0 / 402) < 1e-9)
    #expect(ShowPlace.scale(of: CGSize(width: 402, height: 874)) == 1)
  }
}

#if canImport(ImageIO)
import ImageIO

@Suite struct UprightTests {
  /// Where the first and the last corner of a stored frame's first row must come to stand, across and down from the middle:
  /// the EXIF standard's own table.
  private static let corners: [(CGImagePropertyOrientation, CGPoint, CGPoint)] = [
    (.up, CGPoint(x: -1, y: -1), CGPoint(x: 1, y: -1)), (.upMirrored, CGPoint(x: 1, y: -1), CGPoint(x: -1, y: -1)),
    (.down, CGPoint(x: 1, y: 1), CGPoint(x: -1, y: 1)), (.downMirrored, CGPoint(x: -1, y: 1), CGPoint(x: 1, y: 1)),
    (.leftMirrored, CGPoint(x: -1, y: -1), CGPoint(x: -1, y: 1)), (.right, CGPoint(x: 1, y: -1), CGPoint(x: 1, y: 1)),
    (.rightMirrored, CGPoint(x: 1, y: 1), CGPoint(x: 1, y: -1)), (.left, CGPoint(x: -1, y: 1), CGPoint(x: -1, y: -1)),
  ]
  @Test func everyTurnSetsAFrameUpright() {
    for (turn, first, last) in Self.corners {
      for fromTheTop in [true, false] {
        let way = fromTheTop ? 1.0 : -1, move = turn.upright(fromTheTop: fromTheTop)
        for (stored, wanted) in [(CGPoint(x: -1, y: -way), first), (CGPoint(x: 1, y: -way), last)] {
          let now = stored.applying(move)
          #expect(abs(now.x - wanted.x) < 1e-9 && abs(now.y - wanted.y * way) < 1e-9, "turn \(turn.rawValue), from the top: \(fromTheTop)")
        }
      }
    }
  }
}
#endif
