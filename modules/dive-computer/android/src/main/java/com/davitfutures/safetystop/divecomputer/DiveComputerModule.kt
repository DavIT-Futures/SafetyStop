package com.davitfutures.safetystop.divecomputer

import android.util.Base64
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.atomic.AtomicInteger

class UnsupportedDeviceException(name: String) :
  CodedException("ERR_UNSUPPORTED_DEVICE", "Unsupported dive computer: $name", null)

class DiveComputerModule : Module() {
  // Guarded by `lock`: a handle is freed under the lock, so calls made while
  // holding it never touch a freed session.
  private val sessions = HashMap<Int, Long>()
  private val lock = Any()
  private val nextId = AtomicInteger(1)

  private inline fun withSession(id: Int, block: (Long) -> Unit) {
    synchronized(lock) { sessions[id]?.let(block) }
  }

  private fun emit(id: Int, event: String, body: Map<String, Any?> = emptyMap()) {
    sendEvent(event, body + ("session" to id))
  }

  override fun definition() = ModuleDefinition {
    Name("DiveComputer")

    Events("onWrite", "onPincodeRequest", "onAccessCode", "onDevInfo", "onProgress", "onDive", "onLog")

    Function("identify") { bleName: String ->
      NativeCore.identify(bleName)
    }

    Function("createSession") { bleName: String, accessCode: String?, fingerprint: String?, logLevel: Int? ->
      val id = nextId.getAndIncrement()
      val listener = object : NativeListener {
        override fun onWrite(data: ByteArray): Boolean {
          emit(id, "onWrite", mapOf("data" to Base64.encodeToString(data, Base64.NO_WRAP)))
          return true
        }
        override fun onPincodeRequest() = emit(id, "onPincodeRequest")
        override fun onAccessCode(hex: String) = emit(id, "onAccessCode", mapOf("accessCode" to hex))
        override fun onDevInfo(model: Int, firmware: Int, serial: Int) =
          emit(id, "onDevInfo", mapOf("model" to model, "firmware" to firmware, "serial" to serial))
        override fun onProgress(current: Int, maximum: Int) =
          emit(id, "onProgress", mapOf("current" to current, "maximum" to maximum))
        override fun onDive(json: String) = emit(id, "onDive", mapOf("json" to json))
        override fun onLog(level: Int, message: String) =
          emit(id, "onLog", mapOf("level" to level, "message" to message))
      }

      val handle = NativeCore.create(bleName, listener)
      if (handle == 0L) throw UnsupportedDeviceException(bleName)
      if (!accessCode.isNullOrEmpty()) NativeCore.setAccessCode(handle, accessCode)
      if (!fingerprint.isNullOrEmpty()) NativeCore.setFingerprint(handle, fingerprint)
      if (logLevel != null) NativeCore.setLogLevel(handle, logLevel)
      synchronized(lock) { sessions[id] = handle }
      id
    }

    AsyncFunction("runSession") { id: Int, promise: Promise ->
      val handle = synchronized(lock) { sessions[id] }
      if (handle == null) {
        promise.reject("ERR_NO_SESSION", "Unknown session $id", null)
        return@AsyncFunction
      }
      Thread({
        val status = NativeCore.run(handle)
        val message = NativeCore.statusString(status)
        synchronized(lock) {
          sessions.remove(id)
          NativeCore.free(handle)
        }
        promise.resolve(mapOf("status" to status, "message" to message))
      }, "SafetyStop.DiveSession.$id").start()
    }

    Function("push") { id: Int, base64: String ->
      val data = Base64.decode(base64, Base64.DEFAULT)
      withSession(id) { NativeCore.push(it, data) }
    }

    Function("setPincode") { id: Int, pincode: String? ->
      withSession(id) { NativeCore.setPincode(it, pincode) }
    }

    Function("cancel") { id: Int ->
      withSession(id) { NativeCore.cancel(it) }
    }
  }
}
