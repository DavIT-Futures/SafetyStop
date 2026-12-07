/*
 * JNI bridge between NativeCore.kt and the SafetyStop native core.
 *
 * All core callbacks fire on the thread that calls run(), which is a Java
 * thread, so the JNIEnv captured at the start of run() is valid for them.
 */
#include <jni.h>
#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <android/log.h>

#include "safetystop_dc.h"

#define TAG "SafetyStopDC"

typedef struct jni_session_t {
	ss_session_t *session;
	jobject listener; /* global ref */
	JNIEnv *env;      /* valid only during run() */
	jmethodID on_write, on_pincode, on_accesscode, on_devinfo, on_progress, on_dive, on_log;
} jni_session_t;

static int
check_exception (JNIEnv *env)
{
	if ((*env)->ExceptionCheck (env)) {
		(*env)->ExceptionDescribe (env);
		(*env)->ExceptionClear (env);
		return 1;
	}
	return 0;
}

static void
call_string (jni_session_t *j, jmethodID method, const char *value)
{
	JNIEnv *env = j->env;
	if (!env)
		return;
	jstring str = (*env)->NewStringUTF (env, value ? value : "");
	if (!str) {
		check_exception (env);
		return;
	}
	(*env)->CallVoidMethod (env, j->listener, method, str);
	check_exception (env);
	(*env)->DeleteLocalRef (env, str);
}

static int
cb_write (void *ud, const unsigned char *data, size_t size)
{
	jni_session_t *j = ud;
	JNIEnv *env = j->env;
	if (!env)
		return -1;
	jbyteArray array = (*env)->NewByteArray (env, (jsize) size);
	if (!array) {
		check_exception (env);
		return -1;
	}
	(*env)->SetByteArrayRegion (env, array, 0, (jsize) size, (const jbyte *) data);
	jboolean ok = (*env)->CallBooleanMethod (env, j->listener, j->on_write, array);
	int failed = check_exception (env);
	(*env)->DeleteLocalRef (env, array);
	return (ok && !failed) ? 0 : -1;
}

static void
cb_pincode (void *ud)
{
	jni_session_t *j = ud;
	if (!j->env)
		return;
	(*j->env)->CallVoidMethod (j->env, j->listener, j->on_pincode);
	check_exception (j->env);
}

static void
cb_accesscode (void *ud, const char *hex)
{
	jni_session_t *j = ud;
	call_string (j, j->on_accesscode, hex);
}

static void
cb_devinfo (void *ud, unsigned int model, unsigned int firmware, unsigned int serial)
{
	jni_session_t *j = ud;
	if (!j->env)
		return;
	(*j->env)->CallVoidMethod (j->env, j->listener, j->on_devinfo, (jint) model, (jint) firmware, (jint) serial);
	check_exception (j->env);
}

static void
cb_progress (void *ud, unsigned int current, unsigned int maximum)
{
	jni_session_t *j = ud;
	if (!j->env)
		return;
	(*j->env)->CallVoidMethod (j->env, j->listener, j->on_progress, (jint) current, (jint) maximum);
	check_exception (j->env);
}

static void
cb_dive (void *ud, const char *json)
{
	jni_session_t *j = ud;
	call_string (j, j->on_dive, json);
}

static void
cb_log (void *ud, int level, const char *message)
{
	jni_session_t *j = ud;
	__android_log_print (level <= SS_LOG_ERROR ? ANDROID_LOG_ERROR : ANDROID_LOG_DEBUG, TAG, "%s", message);
	JNIEnv *env = j->env;
	if (!env)
		return;
	jstring str = (*env)->NewStringUTF (env, message ? message : "");
	if (!str) {
		check_exception (env);
		return;
	}
	(*env)->CallVoidMethod (env, j->listener, j->on_log, (jint) level, str);
	check_exception (env);
	(*env)->DeleteLocalRef (env, str);
}

static jni_session_t *
from_handle (jlong handle)
{
	return (jni_session_t *) (intptr_t) handle;
}

#define FN(name) Java_com_davitfutures_safetystop_divecomputer_NativeCore_##name

JNIEXPORT jstring JNICALL
FN(identify) (JNIEnv *env, jclass cls, jstring name)
{
	const char *cname = (*env)->GetStringUTFChars (env, name, NULL);
	char model[64] = "";
	int ok = ss_identify (cname, model, sizeof (model));
	(*env)->ReleaseStringUTFChars (env, name, cname);
	return ok ? (*env)->NewStringUTF (env, model) : NULL;
}

JNIEXPORT jlong JNICALL
FN(create) (JNIEnv *env, jclass cls, jstring name, jobject listener)
{
	jni_session_t *j = calloc (1, sizeof (*j));
	if (!j)
		return 0;

	/* Each lookup is checked right away: calling JNI with an exception
	 * pending aborts the whole app. */
	jclass lc = (*env)->GetObjectClass (env, listener);
	static const struct { const char *name, *sig; size_t offset; } methods[] = {
		{ "onWrite", "([B)Z", offsetof (jni_session_t, on_write) },
		{ "onPincodeRequest", "()V", offsetof (jni_session_t, on_pincode) },
		{ "onAccessCode", "(Ljava/lang/String;)V", offsetof (jni_session_t, on_accesscode) },
		{ "onDevInfo", "(III)V", offsetof (jni_session_t, on_devinfo) },
		{ "onProgress", "(II)V", offsetof (jni_session_t, on_progress) },
		{ "onDive", "(Ljava/lang/String;)V", offsetof (jni_session_t, on_dive) },
		{ "onLog", "(ILjava/lang/String;)V", offsetof (jni_session_t, on_log) },
	};
	for (size_t i = 0; i < sizeof (methods) / sizeof (methods[0]); i++) {
		jmethodID id = (*env)->GetMethodID (env, lc, methods[i].name, methods[i].sig);
		if (!id || (*env)->ExceptionCheck (env)) {
			(*env)->ExceptionClear (env);
			char msg[160];
			snprintf (msg, sizeof (msg), "JNI: listener method %s%s not found", methods[i].name, methods[i].sig);
			ss_diag_write ("E", msg);
			__android_log_print (ANDROID_LOG_ERROR, TAG, "%s", msg);
			(*env)->DeleteLocalRef (env, lc);
			free (j);
			return 0;
		}
		*(jmethodID *) ((char *) j + methods[i].offset) = id;
	}
	(*env)->DeleteLocalRef (env, lc);

	ss_callbacks_t cbs = {
		.userdata = j,
		.write = cb_write,
		.pincode_request = cb_pincode,
		.accesscode = cb_accesscode,
		.devinfo = cb_devinfo,
		.progress = cb_progress,
		.dive = cb_dive,
		.log = cb_log,
	};

	const char *cname = (*env)->GetStringUTFChars (env, name, NULL);
	j->session = ss_session_new (cname, &cbs);
	(*env)->ReleaseStringUTFChars (env, name, cname);
	if (!j->session) {
		free (j);
		return 0;
	}

	j->listener = (*env)->NewGlobalRef (env, listener);
	return (jlong) (intptr_t) j;
}

static int
set_hex (JNIEnv *env, jlong handle, jstring hex, int (*setter) (ss_session_t *, const char *))
{
	jni_session_t *j = from_handle (handle);
	if (!j || !hex)
		return -1;
	const char *chex = (*env)->GetStringUTFChars (env, hex, NULL);
	int rc = setter (j->session, chex);
	(*env)->ReleaseStringUTFChars (env, hex, chex);
	return rc;
}

JNIEXPORT jint JNICALL
FN(setAccessCode) (JNIEnv *env, jclass cls, jlong handle, jstring hex)
{
	return set_hex (env, handle, hex, ss_session_set_accesscode);
}

JNIEXPORT jint JNICALL
FN(setFingerprint) (JNIEnv *env, jclass cls, jlong handle, jstring hex)
{
	return set_hex (env, handle, hex, ss_session_set_fingerprint);
}

JNIEXPORT void JNICALL
FN(setLogLevel) (JNIEnv *env, jclass cls, jlong handle, jint level)
{
	jni_session_t *j = from_handle (handle);
	if (j)
		ss_session_set_loglevel (j->session, (ss_loglevel_t) level);
}

JNIEXPORT jint JNICALL
FN(run) (JNIEnv *env, jclass cls, jlong handle)
{
	jni_session_t *j = from_handle (handle);
	if (!j)
		return -1;
	j->env = env;
	int rc = ss_session_run (j->session);
	j->env = NULL;
	return rc;
}

JNIEXPORT jstring JNICALL
FN(statusString) (JNIEnv *env, jclass cls, jint status)
{
	return (*env)->NewStringUTF (env, ss_status_string (status));
}

JNIEXPORT void JNICALL
FN(push) (JNIEnv *env, jclass cls, jlong handle, jbyteArray data)
{
	jni_session_t *j = from_handle (handle);
	if (!j || !data)
		return;
	jsize size = (*env)->GetArrayLength (env, data);
	jbyte *bytes = (*env)->GetByteArrayElements (env, data, NULL);
	if (!bytes)
		return;
	ss_session_push (j->session, (const unsigned char *) bytes, (size_t) size);
	(*env)->ReleaseByteArrayElements (env, data, bytes, JNI_ABORT);
}

JNIEXPORT void JNICALL
FN(setPincode) (JNIEnv *env, jclass cls, jlong handle, jstring pin)
{
	jni_session_t *j = from_handle (handle);
	if (!j)
		return;
	if (!pin) {
		ss_session_set_pincode (j->session, NULL);
		return;
	}
	const char *cpin = (*env)->GetStringUTFChars (env, pin, NULL);
	ss_session_set_pincode (j->session, cpin);
	(*env)->ReleaseStringUTFChars (env, pin, cpin);
}

JNIEXPORT void JNICALL
FN(cancel) (JNIEnv *env, jclass cls, jlong handle)
{
	jni_session_t *j = from_handle (handle);
	if (j)
		ss_session_cancel (j->session);
}

JNIEXPORT void JNICALL
FN(free) (JNIEnv *env, jclass cls, jlong handle)
{
	jni_session_t *j = from_handle (handle);
	if (!j)
		return;
	ss_session_free (j->session);
	(*env)->DeleteGlobalRef (env, j->listener);
	free (j);
}

JNIEXPORT jint JNICALL
FN(diagOpen) (JNIEnv *env, jclass cls, jstring path)
{
	const char *cpath = (*env)->GetStringUTFChars (env, path, NULL);
	int rc = ss_diag_open (cpath);
	(*env)->ReleaseStringUTFChars (env, path, cpath);
	return rc;
}

JNIEXPORT void JNICALL
FN(diagWrite) (JNIEnv *env, jclass cls, jstring tag, jstring message)
{
	const char *ctag = (*env)->GetStringUTFChars (env, tag, NULL);
	const char *cmsg = (*env)->GetStringUTFChars (env, message, NULL);
	ss_diag_write (ctag, cmsg);
	(*env)->ReleaseStringUTFChars (env, message, cmsg);
	(*env)->ReleaseStringUTFChars (env, tag, ctag);
}
