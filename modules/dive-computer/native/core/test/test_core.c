/* Smoke tests for the SafetyStop native core (run on Linux/macOS). */
#include <assert.h>
#include <pthread.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <sys/wait.h>
#include <signal.h>

#include "safetystop_dc.h"

static int writes = 0;

static int
on_write (void *ud, const unsigned char *data, size_t size)
{
	(void) ud;
	writes++;
	printf ("  write %zu bytes:", size);
	for (size_t i = 0; i < size; i++)
		printf (" %02x", data[i]);
	printf ("\n");
	return 0;
}

static int warnings_seen = 0;

static void
on_log (void *ud, int level, const char *msg)
{
	(void) ud;
	if (level == SS_LOG_WARNING || strstr (msg, "response code (13)"))
		warnings_seen++;
	printf ("  log[%d] %s\n", level, msg);
}

static void *
cancel_later (void *arg)
{
	usleep (300 * 1000);
	ss_session_cancel (arg);
	return NULL;
}

static void
expect_identify (const char *name, const char *expected)
{
	char model[64] = "";
	int ok = ss_identify (name, model, sizeof (model));
	printf ("identify %-10s -> %s\n", name, ok ? model : "(unknown)");
	if (expected) {
		assert (ok && strcmp (model, expected) == 0);
	} else {
		assert (!ok);
	}
}

static void
run_cancelled (const char *name)
{
	ss_callbacks_t cbs = { .write = on_write, .log = on_log };
	ss_session_t *s = ss_session_new (name, &cbs);
	assert (s);
	assert (ss_session_set_fingerprint (s, "0011aabb") == 0);
	assert (ss_session_set_accesscode (s, "xyz") != 0);

	writes = 0;
	pthread_t t;
	pthread_create (&t, NULL, cancel_later, s);
	int rc = ss_session_run (s);
	pthread_join (t, NULL);
	printf ("run %s -> %d (%s), writes=%d\n", name, rc, ss_status_string (rc), writes);
	assert (rc != 0);
	assert (writes > 0);
	ss_session_free (s);
}


/* ---- Minimal Aqualung i330R emulator: access code + PIN pairing ---- */

static ss_session_t *emu_session;
static int emu_pin_requests = 0;
static int emu_paired = 0;
static char emu_accesscode[64] = "";
static int emu_known = 0; /* device accepts the access code once paired */

static unsigned char
emu_checksum (const unsigned char *data, unsigned int size)
{
	unsigned int csum = 0;
	for (unsigned int i = 0; i < size; i++) {
		unsigned int a = csum ^ data[i];
		unsigned int b = (a >> 7) ^ ((a >> 4) ^ a);
		csum = ((b << 4) & 0xFF) ^ ((b << 1) & 0xFF);
	}
	return csum & 0xFF;
}

static void
emu_reply (unsigned char cmd, unsigned char flag, const unsigned char *payload, unsigned char len)
{
	unsigned char pkt[64] = { 0xCD, flag, cmd, 0, len };
	memcpy (pkt + 5, payload, len);
	pkt[3] = emu_checksum (pkt, 5u + len);
	ss_session_push (emu_session, pkt, 5u + len);
}

static void
emu_last (unsigned char cmd, unsigned char code)
{
	emu_reply (cmd, 0xC0, &code, 1);
}

static const unsigned char EMU_CODE[16] = {1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16};

static int
emu_write (void *ud, const unsigned char *data, size_t size)
{
	(void) ud;
	assert (size >= 5 && data[0] == 0xCD);
	unsigned char flag = data[1], cmd = data[2];
	const unsigned char *payload = data + 5;

	switch (cmd) {
	case 0xFA: /* access request */
		if (flag == 0x40) {
			emu_last (cmd, 1); /* ready */
		} else {
			emu_known = memcmp (payload, EMU_CODE, 16) == 0;
			emu_last (cmd, emu_known ? 2 : 13); /* done / invalid code */
		}
		break;
	case 0xFB: /* access code from PIN */
		if (flag == 0x40) {
			emu_last (cmd, 1);
		} else {
			static const unsigned char pin[6] = {1,2,3,4,5,6};
			if (memcmp (payload, pin, 6) == 0) {
				emu_reply (cmd, 0x80, EMU_CODE, 16);
				emu_last (cmd, 2);
			} else {
				emu_last (cmd, 13);
			}
		}
		break;
	case 0x97: /* authentication */
	case 0x21: /* wakeup (read only) */
	case 0x22: /* wakeup (read/write): pairing done, stop here */
		emu_paired = 1;
		ss_session_cancel (emu_session);
		break;
	default:
		ss_session_cancel (emu_session);
		break;
	}
	return 0;
}

static void *
emu_answer_pin (void *arg)
{
	(void) arg;
	usleep (50 * 1000); /* like a user typing */
	ss_session_set_pincode (emu_session, "123456");
	return NULL;
}

static void
emu_on_pin (void *ud)
{
	(void) ud;
	emu_pin_requests++;
	pthread_t t;
	pthread_create (&t, NULL, emu_answer_pin, NULL);
	pthread_detach (t);
}

static void
emu_on_accesscode (void *ud, const char *hex)
{
	(void) ud;
	snprintf (emu_accesscode, sizeof (emu_accesscode), "%s", hex);
}

static void
run_i330r_pairing (const char *stored_code)
{
	ss_callbacks_t cbs = {
		.write = emu_write,
		.pincode_request = emu_on_pin,
		.accesscode = emu_on_accesscode,
		.log = on_log,
	};
	emu_session = ss_session_new ("GD012345", &cbs);
	assert (emu_session);
	if (stored_code)
		assert (ss_session_set_accesscode (emu_session, stored_code) == 0);
	ss_session_set_loglevel (emu_session, SS_LOG_WARNING);
	warnings_seen = 0;
	emu_pin_requests = emu_paired = 0;
	emu_accesscode[0] = 0;

	int rc = ss_session_run (emu_session);
	printf ("i330R pairing (stored code: %s) -> rc=%d pin_requests=%d accesscode=%s paired=%d\n",
		stored_code ? "yes" : "no", rc, emu_pin_requests, emu_accesscode, emu_paired);
	assert (emu_paired);
	/* "Access denied, no access code" is normal pairing, not a warning. */
	assert (warnings_seen == 0);
	ss_session_free (emu_session);
}

static int
file_contains (const char *path, const char *needle)
{
	static char buf[65536];
	FILE *f = fopen (path, "r");
	if (!f)
		return 0;
	size_t n = fread (buf, 1, sizeof (buf) - 1, f);
	fclose (f);
	buf[n] = 0;
	return strstr (buf, needle) != NULL;
}

static void __attribute__((noinline))
crash_here (volatile int *p)
{
	*p = 42;
}

static void
test_diagnostics (void)
{
	const char *path = "/tmp/safetystop_diag_test.txt";
	unlink (path);

	pid_t pid = fork ();
	if (pid == 0) {
		ss_diag_open (path);
		ss_diag_write ("JS", "about to crash");
		crash_here (NULL);
		_exit (0);
	}
	int status = 0;
	waitpid (pid, &status, 0);
	printf ("diagnostics: child %s\n", WIFSIGNALED (status) ? "crashed as expected" : "did not crash");
	assert (WIFSIGNALED (status) && WTERMSIG (status) == SIGSEGV);
	assert (file_contains (path, "[JS] about to crash"));
	assert (file_contains (path, "*** FATAL SIGSEGV"));
	assert (file_contains (path, "#00"));
}

int
main (void)
{
	setvbuf (stdout, NULL, _IONBF, 0);
	expect_identify ("GD012345", "Aqualung i330R");
	expect_identify ("FQ001124", "Aqualung i770R");
	expect_identify ("Hello", NULL);
	expect_identify ("", NULL);

	ss_callbacks_t none = {0};
	assert (ss_session_new ("FQ001124", &none) == NULL); /* write is required */

	run_cancelled ("FQ001124");
	run_cancelled ("GD012345");

	/* First connection: no stored code -> PIN -> new access code. */
	run_i330r_pairing (NULL);
	assert (emu_pin_requests == 1);
	assert (strcmp (emu_accesscode, "0102030405060708090a0b0c0d0e0f10") == 0);

	/* Next connection: stored code is accepted, no PIN needed. */
	run_i330r_pairing ("0102030405060708090a0b0c0d0e0f10");
	assert (emu_pin_requests == 0);

	test_diagnostics ();

	printf ("OK\n");
	return 0;
}
