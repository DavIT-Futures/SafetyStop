package com.davitfutures.safetystop.divecomputer

/**
 * Callbacks from the native core. All of them fire on the run() thread.
 * Looked up by name from JNI: kept from R8 by consumer-rules.pro.
 */
internal interface NativeListener {
  fun onWrite(data: ByteArray): Boolean
  fun onPincodeRequest()
  fun onAccessCode(hex: String)
  fun onDevInfo(model: Int, firmware: Int, serial: Int)
  fun onProgress(current: Int, maximum: Int)
  fun onDive(json: String)
  fun onLog(level: Int, message: String)
}

/** JNI bindings for native/core/safetystop_dc.h (see src/main/cpp). */
internal object NativeCore {
  init {
    System.loadLibrary("safetystop_jni")
  }

  @JvmStatic external fun identify(name: String): String?
  @JvmStatic external fun create(name: String, listener: NativeListener): Long
  @JvmStatic external fun setAccessCode(handle: Long, hex: String): Int
  @JvmStatic external fun setFingerprint(handle: Long, hex: String): Int
  @JvmStatic external fun setLogLevel(handle: Long, level: Int)
  @JvmStatic external fun run(handle: Long): Int
  @JvmStatic external fun statusString(status: Int): String
  @JvmStatic external fun push(handle: Long, data: ByteArray)
  @JvmStatic external fun setPincode(handle: Long, pin: String?)
  @JvmStatic external fun cancel(handle: Long)
  @JvmStatic external fun free(handle: Long)
  @JvmStatic external fun diagOpen(path: String): Int
  @JvmStatic external fun diagWrite(tag: String, message: String)
}
