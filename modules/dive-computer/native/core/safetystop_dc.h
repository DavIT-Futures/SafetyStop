/*
 * SafetyStop dive computer core.
 *
 * A thin layer over libdivecomputer that lets the app own the Bluetooth LE
 * connection (scanning, connecting, GATT writes and notifications) while
 * libdivecomputer runs the dive computer protocol on a background thread.
 *
 * Data flow:
 *   app BLE notification  -> ss_session_push()      -> libdivecomputer read()
 *   libdivecomputer write() -> callbacks.write()     -> app BLE write
 *
 * All binary values that cross the API (access code, fingerprint) are passed
 * as lowercase hex strings so the Swift and Kotlin wrappers stay trivial.
 */
#ifndef SAFETYSTOP_DC_H
#define SAFETYSTOP_DC_H

#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct ss_session_t ss_session_t;

typedef enum ss_loglevel_t {
	SS_LOG_ERROR = 1,
	SS_LOG_WARNING = 2,
	SS_LOG_INFO = 3,
	SS_LOG_DEBUG = 4,
} ss_loglevel_t;

typedef struct ss_callbacks_t {
	void *userdata;

	/* Send bytes to the BLE write characteristic. Must not block.
	 * Return 0 on success, anything else on failure. Required. */
	int (*write) (void *userdata, const unsigned char *data, size_t size);

	/* The dive computer shows a PIN on its screen and needs it typed in
	 * (Aqualung i330R / Apeks DSX). Answer with ss_session_set_pincode(). */
	void (*pincode_request) (void *userdata);

	/* A new access code was negotiated; persist it per device and pass it
	 * back with ss_session_set_accesscode() next time to skip the PIN. */
	void (*accesscode) (void *userdata, const char *hex);

	/* Model, firmware and serial number reported by the device. */
	void (*devinfo) (void *userdata, unsigned int model, unsigned int firmware, unsigned int serial);

	/* Download progress in bytes. */
	void (*progress) (void *userdata, unsigned int current, unsigned int maximum);

	/* One parsed dive as a JSON object (newest dive first). */
	void (*dive) (void *userdata, const char *json);

	/* Log messages from libdivecomputer and this layer. */
	void (*log) (void *userdata, int level, const char *message);
} ss_callbacks_t;

/* Find the supported model for a BLE advertised name, e.g. "GD012345"
 * (Aqualung i330R) or "FQ001124" (Aqualung i770R). Writes
 * "<vendor> <product>" into out and returns 1, or returns 0 if unknown. */
int ss_identify (const char *ble_name, char *out, size_t outsize);

/* Create a session for a device with the given BLE advertised name.
 * Returns NULL if the name does not match a supported model. */
ss_session_t *ss_session_new (const char *ble_name, const ss_callbacks_t *callbacks);

/* Optional, before ss_session_run(). Return 0 on success. */
int ss_session_set_accesscode (ss_session_t *session, const char *hex);
int ss_session_set_fingerprint (ss_session_t *session, const char *hex);
void ss_session_set_loglevel (ss_session_t *session, ss_loglevel_t level);

/* Feed one BLE notification packet. Safe to call from any thread. */
void ss_session_push (ss_session_t *session, const unsigned char *data, size_t size);

/* Answer a pincode_request. Pass NULL to refuse (aborts the download). */
void ss_session_set_pincode (ss_session_t *session, const char *pincode);

/* Abort a running download. Safe to call from any thread. */
void ss_session_cancel (ss_session_t *session);

/* Connect, download and parse. Blocks until done: call it on a background
 * thread. Returns 0 on success or a negative libdivecomputer status. */
int ss_session_run (ss_session_t *session);

/* Human readable text for a status returned by ss_session_run(). */
const char *ss_status_string (int status);

/* Diagnostics: open an append-only log file that survives crashes and
 * install fatal signal handlers that write a native backtrace to it.
 * Sessions log everything up to their log level into this file. */
int ss_diag_open (const char *path);

/* Append one timestamped line to the diagnostics file (any thread). */
void ss_diag_write (const char *tag, const char *message);

/* Free the session. ss_session_run() must have returned. */
void ss_session_free (ss_session_t *session);

#ifdef __cplusplus
}
#endif

#endif /* SAFETYSTOP_DC_H */
