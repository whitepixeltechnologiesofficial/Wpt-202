import CallKit
import ExpoModulesCore
import Foundation

/// Small facts only iOS knows. The JavaScript side is LifecycleModule in src/native/platform.ts.
public class LifecycleStateModule: Module {
  private let calls = CXCallObserver()

  public func definition() -> ModuleDefinition {
    Name("LifecycleState")

    // Keeps counting while the phone sleeps, and changing the time does not move it (PRD 9.3).
    Function("steadyClock") { () -> Double in
      Double(clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)) / 1_000_000
    }

    // Tells only THAT there is a call. It never says who is calling.
    Function("callActive") { [weak self] () -> Bool in
      self?.calls.calls.contains { !$0.hasEnded } ?? false
    }

    // The database folder. It is left out of iCloud and computer backups (FR-PR-08).
    Function("dataDirectory") { () throws -> String in
      var folder = try FileManager.default
        .url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        .appendingPathComponent("wpt-data", isDirectory: true)
      let database = folder.appendingPathComponent("db", isDirectory: true)
      try FileManager.default.createDirectory(at: database, withIntermediateDirectories: true)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try folder.setResourceValues(values)
      return database.path
    }
  }
}
