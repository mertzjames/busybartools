// micwatch: report when this Mac's microphone is in use, for tools/oncall.sh.
//
//   micwatch [--on-after S] [--off-after S]   print "on" / "off" each time the mic state settles, starting with the
//                                             current state. A state must hold for S seconds before it is reported
//                                             (defaults 2 and 5), so short blips don't flap the bar.
//   micwatch --once                           print the current state and exit
//
// It asks Core Audio whether any process is capturing from an input device (macOS 14.2+), and falls back to "is any
// input device running" on older systems. It never opens the microphone, so it needs no microphone permission.

import CoreAudio
import Foundation

func propertyAddress(_ selector: AudioObjectPropertySelector,
                     _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal) -> AudioObjectPropertyAddress {
  AudioObjectPropertyAddress(mSelector: selector, mScope: scope, mElement: kAudioObjectPropertyElementMain)
}

func objectList(_ object: AudioObjectID, _ selector: AudioObjectPropertySelector) -> [AudioObjectID] {
  var address = propertyAddress(selector)
  var size: UInt32 = 0
  guard AudioObjectGetPropertyDataSize(object, &address, 0, nil, &size) == noErr, size > 0 else { return [] }
  var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
  guard AudioObjectGetPropertyData(object, &address, 0, nil, &size, &ids) == noErr else { return [] }
  return ids
}

func flag(_ object: AudioObjectID, _ selector: AudioObjectPropertySelector) -> Bool {
  var address = propertyAddress(selector)
  var value: UInt32 = 0
  var size = UInt32(MemoryLayout<UInt32>.size)
  return AudioObjectGetPropertyData(object, &address, 0, nil, &size, &value) == noErr && value != 0
}

func hasInputStreams(_ device: AudioObjectID) -> Bool {
  var address = propertyAddress(kAudioDevicePropertyStreams, kAudioObjectPropertyScopeInput)
  var size: UInt32 = 0
  return AudioObjectGetPropertyDataSize(device, &address, 0, nil, &size) == noErr && size > 0
}

let system = AudioObjectID(kAudioObjectSystemObject)

func micInUse() -> Bool {
  if #available(macOS 14.2, *) {
    // Per process: only true while something records, not while a headset just plays audio.
    return objectList(system, kAudioHardwarePropertyProcessObjectList)
      .contains { flag($0, kAudioProcessPropertyIsRunningInput) }
  }
  // Older macOS: a device with input streams that is running. A combined headset also runs for playback.
  return objectList(system, kAudioHardwarePropertyDevices)
    .contains { hasInputStreams($0) && flag($0, kAudioDevicePropertyDeviceIsRunningSomewhere) }
}

func say(_ on: Bool) {
  print(on ? "on" : "off")
  fflush(stdout)
}

var onAfter = 2.0
var offAfter = 5.0
var args = CommandLine.arguments.dropFirst()
while let arg = args.popFirst() {
  switch arg {
  case "--once":
    say(micInUse())
    exit(0)
  case "--on-after", "--off-after":
    guard let text = args.popFirst(), let seconds = Double(text), seconds >= 0 else {
      FileHandle.standardError.write("micwatch: \(arg) needs a number of seconds\n".data(using: .utf8)!)
      exit(2)
    }
    if arg == "--on-after" { onAfter = seconds } else { offAfter = seconds }
  default:
    FileHandle.standardError.write("usage: micwatch [--once] [--on-after S] [--off-after S]\n".data(using: .utf8)!)
    exit(2)
  }
}

let parent = getppid()
var reported: Bool? = nil
var candidate = micInUse()
var since = Date()
while true {
  let now = micInUse()
  if now != candidate {
    candidate = now
    since = Date()
  }
  let hold = candidate ? onAfter : offAfter
  if candidate != reported && Date().timeIntervalSince(since) >= hold {
    reported = candidate
    say(candidate)
  }
  if getppid() != parent { exit(0) }  // the script that started us is gone
  Thread.sleep(forTimeInterval: 1)
}
