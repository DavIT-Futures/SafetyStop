package com.davitfutures.safetystop.divecomputer

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import android.util.Base64
import android.util.Log
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.atomic.AtomicInteger

class UnsupportedDeviceException(name: String) :
  CodedException("ERR_SESSION", "Cannot create a session for $name (unsupported device or native error, see log)", null)

class DiveComputerModule : Module() {
  // Guarded by `lock`: a handle is freed under the lock, so calls made while
  // holding it never touch a freed session.
  private val sessions = HashMap<Int, Long>()
  private val lock = Any()
  private val nextId = AtomicInteger(1)

  private inline fun withSession(id: Int, block: (Long) -> Unit) {
    synchronized(lock) { sessions[id]?.let(block) }
  }

  private var logFile: File? = null

  private fun installCrashHandler() {
    if (crashHandlerInstalled) return
    crashHandlerInstalled = true
    val previous = Thread.getDefaultUncaughtExceptionHandler()
    Thread.setDefaultUncaughtExceptionHandler { thread, error ->
      try {
        NativeCore.diagWrite("CRASH", "Uncaught in ${thread.name}: ${Log.getStackTraceString(error)}")
      } catch (_: Throwable) {
      }
      previous?.uncaughtException(thread, error)
    }
  }

  /** Why the previous run of the app ended (Android 11+). */
  private fun lastExitInfo(context: Context): String? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return null
    val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return null
    val info = am.getHistoricalProcessExitReasons(context.packageName, 0, 1).firstOrNull() ?: return null
    val reason = when (info.reason) {
      ApplicationExitInfo.REASON_CRASH -> "crash (Java/Kotlin/JS)"
      ApplicationExitInfo.REASON_CRASH_NATIVE -> "crash (native)"
      ApplicationExitInfo.REASON_ANR -> "ANR (app not responding)"
      ApplicationExitInfo.REASON_LOW_MEMORY -> "low memory"
      ApplicationExitInfo.REASON_EXIT_SELF -> "app exited"
      ApplicationExitInfo.REASON_USER_REQUESTED -> "closed by user"
      ApplicationExitInfo.REASON_SIGNALED -> "killed by signal"
      else -> "reason ${info.reason}"
    }
    val time = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(Date(info.timestamp))
    return "$time $reason, status ${info.status}: ${info.description ?: ""}"
  }

  private fun emit(id: Int, event: String, body: Map<String, Any?> = emptyMap()) {
    sendEvent(event, body + ("session" to id))
  }

  override fun definition() = ModuleDefinition {
    Name("DiveComputer")

    Events("onWrite", "onPincodeRequest", "onAccessCode", "onDevInfo", "onProgress", "onDive", "onLog")

    // Opens the crash-proof log file. Returns the previous run's log and exit reason.
    Function("startDiagnostics") {
      val context = appContext.reactContext ?: return@Function null
      val current = File(context.filesDir, "safetystop-log.txt")
      val previous = File(context.filesDir, "safetystop-log-prev.txt")
      val previousLog = if (current.exists()) current.readText().takeLast(LOG_LIMIT) else null
      if (current.exists()) {
        previous.delete()
        current.renameTo(previous)
      }
      NativeCore.diagOpen(current.absolutePath)
      logFile = current
      installCrashHandler()
      NativeCore.diagWrite(
        "APP",
        "Start: ${Build.MANUFACTURER} ${Build.MODEL}, Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})",
      )
      mapOf("previousLog" to previousLog, "lastExit" to lastExitInfo(context))
    }

    Function("appendLog") { tag: String, message: String ->
      NativeCore.diagWrite(tag, message)
    }

    Function("readLog") {
      logFile?.takeIf { it.exists() }?.readText()?.takeLast(LOG_LIMIT)
    }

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

private const val LOG_LIMIT = 200_000

@Volatile
private var crashHandlerInstalled = false
