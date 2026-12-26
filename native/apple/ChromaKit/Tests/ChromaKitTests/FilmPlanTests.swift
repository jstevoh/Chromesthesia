import Foundation
import Testing
@testable import ChromaKit

// Sizes, lengths and room, without a film: this runs on Linux too.

@Test func everyPlaceGetsItsShape() {
  func size(_ place: FilmPlace, _ in4K: Bool, _ screen: Double = 1) -> [Int] { let plan = FilmPlan(for: place, seconds: 30, in4K: in4K, screen: screen); return [plan.width, plan.height] }
  #expect(size(.tiktok, true) == [1080, 1920], "TikTok shows no more")
  #expect(size(.reels, false) == [1080, 1920])
  #expect(size(.shorts, true) == [2160, 3840])
  #expect(size(.youtube, false) == [1920, 1080] && size(.youtube, true) == [3840, 2160])
  #expect(size(.square, false) == [1080, 1080])
  #expect(size(.screen, false, 0.462) == [886, 1920] && size(.screen, false, 1.6) == [1920, 1200])
  for screen in [0.01, 0.31, 0.777, 1, 1.333, 9] { #expect(size(.screen, true, screen).allSatisfy { $0 % 2 == 0 && $0 >= 640 && $0 <= 3840 }, "\(screen)") }
}

@Test func everyPlaceTakesItsLengths() {
  #expect(FilmPlace.tiktok.lengths.last == 600 && FilmPlace.reels.lengths.last == 1200 && FilmPlace.shorts.lengths.last == 180 && FilmPlace.youtube.lengths.last == 3600)
  #expect(FilmPlace.shorts.nearest(3600) == 180 && FilmPlace.reels.nearest(1800) == 1200 && FilmPlace.tiktok.nearest(30) == 30 && FilmPlace.youtube.nearest(1) == 10)
  #expect(FilmPlace.reels.remark(180) == nil && FilmPlace.reels.remark(300) != nil && FilmPlace.youtube.remark(600) == nil && FilmPlace.youtube.remark(1200) != nil)
}

@Test func theRateIsWhatTheServicesAskFor() {
  func rate(_ place: FilmPlace, _ seconds: Int, _ in4K: Bool = false) -> Double { Double(FilmPlan(for: place, seconds: seconds, in4K: in4K).pictureRate) / 1e6 }
  #expect(rate(.youtube, 60) == 12)
  #expect((35...45).contains(rate(.youtube, 60, true)), "YouTube's own numbers")
  #expect(rate(.tiktok, 120) == 12 && (3...4).contains(rate(.tiktok, 600)))
  // What TikTok's app takes from a phone.
  for seconds in FilmPlace.tiktok.lengths { #expect(FilmPlan(for: .tiktok, seconds: seconds).bytes < 287_000_000, "\(seconds) s") }
}

@Test func aFilmIsMadeInParts() {
  for (seconds, parts, last) in [(10, 1, 300), (15, 2, 150), (3600, 360, 300)] {
    let plan = FilmPlan(for: .youtube, seconds: seconds)
    #expect(plan.parts == parts && plan.frames(in: parts - 1) == last && (0..<parts).reduce(0) { $0 + plan.frames(in: $1) } == seconds * 30)
  }
}

/// Goes through a film as the exporter does, on a disk with `free` bytes: how long it gets, and the least room there was.
private func fill(_ plan: FilmPlan, free: Int64, larger: Double = 1) -> (seconds: Int, least: Int64, isFaded: Bool) {
  var made: Int64 = 0, seconds = 0, least = free
  for part in 0..<plan.parts {
    let long = Double(plan.frames(in: part)) / 30
    guard plan.canStart(part, free: free - made, made: made) else { return (seconds, least, false) }
    let isLast = plan.isLast(part, free: free - made, made: made)
    made += Int64(Double(plan.bytes(of: long)) * larger)
    seconds += Int(long)
    // The joining writes all of it once more, twice when it can play while it is sent.
    least = min(least, free - made * (plan.playsWhileSent ? 3 : 2))
    if isLast { break }
  }
  return (seconds, least, true)
}

@Test func aFullDiskEndsItInTime() {
  for plan in [FilmPlan(for: .shorts, seconds: 30, in4K: true), FilmPlan(for: .tiktok, seconds: 60), FilmPlan(for: .shorts, seconds: 180, in4K: true), FilmPlan(for: .youtube, seconds: 3600, in4K: true)] {
    var most = 0
    for step in 0...40 {
      let free = plan.bytes * Int64(step) / 7, (seconds, least, _) = fill(plan, free: free), told = plan.fits(in: free)
      #expect(seconds == 0 || least >= FilmPlan.spare, "\(plan) with \(free): \(least) left")
      #expect(told == seconds, "\(free): \(told) told, \(seconds) made")
      #expect(seconds >= most)
      most = seconds
    }
    #expect(most == plan.seconds)
  }
}

@Test func aPartThatGetsTooLargeDoesNotCutTheSound() {
  // The first Mac run: the encoder went over what it was told, and the film stopped after the part before without a fade.
  let small = FilmPlan(width: 640, height: 320, seconds: 60, pictureRate: 1_500_000), room = 3 * small.bytes(of: 20) + FilmPlan.spare + 1000
  let (seconds, least, isFaded) = fill(small, free: room, larger: 1.3)
  #expect(seconds == 20 && isFaded && least > FilmPlan.spare / 2)
  for step in 0...20 {
    let plan = FilmPlan(for: .youtube, seconds: 600), made = fill(plan, free: FilmPlan.spare + plan.bytes * Int64(step) / 7, larger: 1.3)
    #expect(made.seconds == 0 || made.isFaded)
  }
}

@Test func tellsHowLongItTakes() throws {
  var pace = FilmPace()
  #expect(pace.left(60) == nil)
  pace.took(5, for: 10)
  #expect(pace.left(60) == 30)
  for _ in 0..<4 { pace.took(20, for: 10) }
  #expect(pace.left(60) == 120, "the device got slower")
}
