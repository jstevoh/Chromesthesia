import Foundation

/// The picture on another screen, a projector or a television: where it stands, and how large
/// its points are. The device then shows the same part of the picture as the wall, or a point
/// would play a colour that nobody sees under it.
public enum ShowPlace {
  /// The largest place of this shape, width over height, in the middle of a space.
  public static func fit(shape: Double, in space: CGSize) -> CGRect {
    guard shape > 0, shape.isFinite, space.width > 0, space.height > 0 else { return CGRect(origin: .zero, size: space) }
    let w = min(space.width, space.height * shape), h = min(space.height, space.width / shape)
    return CGRect(x: (space.width - w) / 2, y: (space.height - h) / 2, width: w, height: h)
  }
  /// The same on the device with the controls: in the upper half where it fits there, because on a
  /// phone the controls open over the lower one.
  public static func besideControls(shape: Double, in space: CGSize) -> CGRect {
    var place = fit(shape: shape, in: space)
    if place.height <= space.height / 2 { place.origin.y = (space.height / 2 - place.height) / 2 }
    return place
  }
  /// How much larger all that is drawn on the picture is than on a phone's screen, as in a film (FilmArt.swift).
  public static func scale(of wall: CGSize) -> Double { max(0.1, min(wall.width, wall.height) / 402) }
}
