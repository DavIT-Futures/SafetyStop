# SafetyStop native bridge: the C code finds these classes and methods by name
# through JNI, so R8 must not rename or remove them in release builds.
-keep class com.davitfutures.safetystop.divecomputer.NativeCore {
    native <methods>;
}
-keep interface com.davitfutures.safetystop.divecomputer.NativeListener { *; }
-keepclassmembers class * implements com.davitfutures.safetystop.divecomputer.NativeListener {
    public *;
}
