import ExpoModulesCore
import UIKit

/// One download from one dive computer. Owns the C session and runs it on a
/// dedicated thread; every C callback fires on that thread.
final class DiveSession {
  let id: Int
  weak var module: DiveComputerModule?
  var handle: OpaquePointer?

  init(id: Int, module: DiveComputerModule) {
    self.id = id
    self.module = module
  }

  func emit(_ event: String, _ body: [String: Any?] = [:]) {
    var payload = body
    payload["session"] = id
    module?.sendEvent(event, payload)
  }
}

private func session(_ ud: UnsafeMutableRawPointer?) -> DiveSession {
  return Unmanaged<DiveSession>.fromOpaque(ud!).takeUnretainedValue()
}

private let logLimit = 200_000

private func readTail(_ url: URL) -> String? {
  guard let data = try? Data(contentsOf: url) else { return nil }
  return String(decoding: data.suffix(logLimit), as: UTF8.self)
}

private var exceptionHandlerInstalled = false

public class DiveComputerModule: Module {
  private var logURL: URL?
  private var sessions: [Int: DiveSession] = [:]
  private var nextId = 1
  private let lock = NSLock()

  private func find(_ id: Int) -> DiveSession? {
    lock.lock()
    defer { lock.unlock() }
    return sessions[id]
  }

  /// Runs `body` with the session handle while holding the lock. Handles are
  /// freed under the same lock, so `body` never sees a freed session.
  private func withHandle(_ id: Int, _ body: (OpaquePointer) -> Void) {
    lock.lock()
    defer { lock.unlock() }
    if let handle = sessions[id]?.handle {
      body(handle)
    }
  }

  public func definition() -> ModuleDefinition {
    Name("DiveComputer")

    Events("onWrite", "onPincodeRequest", "onAccessCode", "onDevInfo", "onProgress", "onDive", "onLog")

    // Opens the crash-proof log file. Returns the previous run's log.
    Function("startDiagnostics") { () -> [String: String?] in
      let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
      let current = dir.appendingPathComponent("safetystop-log.txt")
      let previous = dir.appendingPathComponent("safetystop-log-prev.txt")
      let previousLog = readTail(current)
      if previousLog != nil {
        try? FileManager.default.removeItem(at: previous)
        try? FileManager.default.moveItem(at: current, to: previous)
      }
      ss_diag_open(current.path)
      self.logURL = current
      if !exceptionHandlerInstalled {
        exceptionHandlerInstalled = true
        NSSetUncaughtExceptionHandler { exception in
          let text = "\(exception.name.rawValue): \(exception.reason ?? "")\n\(exception.callStackSymbols.joined(separator: "\n"))"
          ss_diag_write("CRASH", text)
        }
      }
      let device = UIDevice.current
      ss_diag_write("APP", "Start: \(device.model), \(device.systemName) \(device.systemVersion)")
      return ["previousLog": previousLog, "lastExit": nil]
    }

    Function("appendLog") { (tag: String, message: String) in
      ss_diag_write(tag, message)
    }

    Function("readLog") { () -> String? in
      guard let url = self.logURL else { return nil }
      return readTail(url)
    }

    // Returns "Aqualung i330R" etc. for a BLE advertised name, or nil.
    Function("identify") { (bleName: String) -> String? in
      var buffer = [CChar](repeating: 0, count: 64)
      guard ss_identify(bleName, &buffer, buffer.count) != 0 else { return nil }
      return String(cString: buffer)
    }

    // Creates a session and returns its id. Run it with runSession().
    Function("createSession") { (bleName: String, accessCode: String?, fingerprint: String?, logLevel: Int?) -> Int in
      self.lock.lock()
      let id = self.nextId
      self.nextId += 1
      self.lock.unlock()

      let s = DiveSession(id: id, module: self)
      let ud = Unmanaged.passUnretained(s).toOpaque()

      var cbs = ss_callbacks_t()
      cbs.userdata = ud
      cbs.write = { ud, data, size in
        guard let data = data else { return -1 }
        let base64 = Data(bytes: data, count: size).base64EncodedString()
        session(ud).emit("onWrite", ["data": base64])
        return 0
      }
      cbs.pincode_request = { ud in
        session(ud).emit("onPincodeRequest")
      }
      cbs.accesscode = { ud, hex in
        session(ud).emit("onAccessCode", ["accessCode": String(cString: hex!)])
      }
      cbs.devinfo = { ud, model, firmware, serial in
        session(ud).emit("onDevInfo", ["model": Int(model), "firmware": Int(firmware), "serial": Int(serial)])
      }
      cbs.progress = { ud, current, maximum in
        session(ud).emit("onProgress", ["current": Int(current), "maximum": Int(maximum)])
      }
      cbs.dive = { ud, json in
        session(ud).emit("onDive", ["json": String(cString: json!)])
      }
      cbs.log = { ud, level, message in
        session(ud).emit("onLog", ["level": Int(level), "message": String(cString: message!)])
      }

      guard let handle = ss_session_new(bleName, &cbs) else {
        throw UnsupportedDeviceException(bleName)
      }
      s.handle = handle
      if let accessCode = accessCode, !accessCode.isEmpty {
        ss_session_set_accesscode(handle, accessCode)
      }
      if let fingerprint = fingerprint, !fingerprint.isEmpty {
        ss_session_set_fingerprint(handle, fingerprint)
      }
      if let logLevel = logLevel {
        ss_session_set_loglevel(handle, ss_loglevel_t(rawValue: UInt32(logLevel)))
      }

      self.lock.lock()
      self.sessions[id] = s
      self.lock.unlock()
      return id
    }

    // Runs the download on a background thread. Resolves with the status
    // when finished; the session is freed afterwards.
    AsyncFunction("runSession") { (id: Int, promise: Promise) in
      guard let s = self.find(id), let handle = s.handle else {
        promise.reject("ERR_NO_SESSION", "Unknown session \(id)")
        return
      }
      let thread = Thread {
        let status = ss_session_run(handle)
        let message = String(cString: ss_status_string(status))
        self.lock.lock()
        self.sessions.removeValue(forKey: id)
        s.handle = nil
        ss_session_free(handle)
        self.lock.unlock()
        promise.resolve(["status": Int(status), "message": message])
      }
      thread.name = "SafetyStop.DiveSession.\(id)"
      thread.qualityOfService = .userInitiated
      thread.start()
    }

    // Feed one BLE notification (base64, as delivered by the BLE library).
    Function("push") { (id: Int, base64: String) in
      guard let data = Data(base64Encoded: base64) else { return }
      self.withHandle(id) { handle in
        data.withUnsafeBytes { raw in
          ss_session_push(handle, raw.bindMemory(to: UInt8.self).baseAddress, data.count)
        }
      }
    }

    Function("setPincode") { (id: Int, pincode: String?) in
      self.withHandle(id) { handle in
        ss_session_set_pincode(handle, pincode)
      }
    }

    Function("cancel") { (id: Int) in
      self.withHandle(id) { handle in
        ss_session_cancel(handle)
      }
    }
  }
}

final class UnsupportedDeviceException: GenericException<String> {
  override var reason: String {
    "Unsupported dive computer: \(param)"
  }
}
