// Prints the main screen's size and its modes and, given a width and a height, changes it to that mode
// until the login session ends. For the hosted macOS runner, whose screen starts at 1024 x 768, less
// than the app's first window.
//
// Usage: swift scripts/macos-screen.swift [<width> <height>]
import CoreGraphics
import Foundation

let screen = CGMainDisplayID()
func size() -> String { "\(CGDisplayPixelsWide(screen)) x \(CGDisplayPixelsHigh(screen))" }
let modes = (CGDisplayCopyAllDisplayModes(screen, nil) as? [CGDisplayMode]) ?? []
print("the screen is \(size()); modes:", modes.map { "\($0.width)x\($0.height)" }.joined(separator: " "))

let asked = CommandLine.arguments.suffix(2).compactMap { Int($0) }
if asked.count == 2 {
  guard let mode = modes.first(where: { $0.width == asked[0] && $0.height == asked[1] }) else {
    print("no mode of \(asked[0]) x \(asked[1])")
    exit(1)
  }
  var config: CGDisplayConfigRef?
  CGBeginDisplayConfiguration(&config)
  CGConfigureDisplayWithDisplayMode(config, screen, mode, nil)
  let result = CGCompleteDisplayConfiguration(config, .forSession)
  print("now \(size())")
  if result != .success || CGDisplayPixelsWide(screen) != asked[0] { exit(1) }
}
