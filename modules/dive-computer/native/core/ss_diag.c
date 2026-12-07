/*
 * Crash-proof diagnostics for SafetyStop: an append-only log file written
 * with plain write() calls, plus fatal signal handlers that record the signal
 * and a native backtrace before handing over to the system crash handler.
 */
#include "safetystop_dc.h"

#include <dlfcn.h>
#include <stdint.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <sys/time.h>
#include <time.h>
#include <unistd.h>
#include <unwind.h>

static int diag_fd = -1;

static const int fatal_signals[] = { SIGSEGV, SIGABRT, SIGBUS, SIGILL, SIGFPE };
#define NFATAL (sizeof (fatal_signals) / sizeof (fatal_signals[0]))
static struct sigaction previous[NFATAL];
static int handlers_installed = 0;

static void
diag_raw (const char *text, size_t len)
{
	if (diag_fd < 0)
		return;
	while (len > 0) {
		ssize_t n = write (diag_fd, text, len);
		if (n <= 0)
			return;
		text += n;
		len -= (size_t) n;
	}
}

void
ss_diag_write (const char *tag, const char *message)
{
	if (diag_fd < 0)
		return;
	struct timeval tv;
	gettimeofday (&tv, NULL);
	struct tm tm;
	time_t secs = tv.tv_sec;
	localtime_r (&secs, &tm);

	/* One write() per line keeps lines from different threads intact;
	 * long messages (stack traces) are written in pieces. */
	char line[2048];
	int n = snprintf (line, sizeof (line), "%02d:%02d:%02d.%03d [%s] %s\n",
		tm.tm_hour, tm.tm_min, tm.tm_sec, (int) (tv.tv_usec / 1000),
		tag ? tag : "-", message ? message : "");
	if (n < 0)
		return;
	if ((size_t) n < sizeof (line)) {
		diag_raw (line, (size_t) n);
		return;
	}
	n = snprintf (line, sizeof (line), "%02d:%02d:%02d.%03d [%s] ",
		tm.tm_hour, tm.tm_min, tm.tm_sec, (int) (tv.tv_usec / 1000), tag ? tag : "-");
	diag_raw (line, (size_t) n);
	diag_raw (message, strlen (message));
	diag_raw ("\n", 1);
}

typedef struct {
	void *pcs[48];
	int count;
} bt_state_t;

static _Unwind_Reason_Code
bt_step (struct _Unwind_Context *ctx, void *arg)
{
	bt_state_t *st = arg;
	uintptr_t pc = _Unwind_GetIP (ctx);
	if (pc && st->count < 48)
		st->pcs[st->count++] = (void *) pc;
	return st->count < 48 ? _URC_NO_REASON : _URC_END_OF_STACK;
}

static const char *
signal_name (int sig)
{
	switch (sig) {
	case SIGSEGV: return "SIGSEGV";
	case SIGABRT: return "SIGABRT";
	case SIGBUS: return "SIGBUS";
	case SIGILL: return "SIGILL";
	case SIGFPE: return "SIGFPE";
	default: return "signal";
	}
}

static void
fatal_handler (int sig, siginfo_t *info, void *uc)
{
	(void) uc;
	char buf[512];
	int n = snprintf (buf, sizeof (buf), "\n*** FATAL %s (code %d, addr %p) ***\n",
		signal_name (sig), info ? info->si_code : 0, info ? info->si_addr : NULL);
	diag_raw (buf, (size_t) n);

	bt_state_t st = { .count = 0 };
	_Unwind_Backtrace (bt_step, &st);
	for (int i = 0; i < st.count; i++) {
		Dl_info dl;
		memset (&dl, 0, sizeof (dl));
		if (dladdr (st.pcs[i], &dl) && dl.dli_fname) {
			const char *file = strrchr (dl.dli_fname, '/');
			file = file ? file + 1 : dl.dli_fname;
			n = snprintf (buf, sizeof (buf), "  #%02d %s+0x%lx %s\n", i, file,
				(unsigned long) ((char *) st.pcs[i] - (char *) dl.dli_fbase),
				dl.dli_sname ? dl.dli_sname : "");
		} else {
			n = snprintf (buf, sizeof (buf), "  #%02d %p\n", i, st.pcs[i]);
		}
		diag_raw (buf, (size_t) n);
	}

	/* Restore the previous handler (the system crash reporter) and return:
	 * the faulting instruction runs again and the original handler takes over.
	 * For signals sent with raise()/abort(), re-raise explicitly. */
	for (size_t i = 0; i < NFATAL; i++) {
		if (fatal_signals[i] == sig) {
			sigaction (sig, &previous[i], NULL);
			break;
		}
	}
	if (!info || info->si_code <= 0)
		raise (sig);
}

int
ss_diag_open (const char *path)
{
	if (diag_fd >= 0) {
		close (diag_fd);
		diag_fd = -1;
	}
	if (path) {
		diag_fd = open (path, O_WRONLY | O_CREAT | O_APPEND, 0644);
		if (diag_fd < 0)
			return -1;
	}

	if (!handlers_installed) {
		struct sigaction sa;
		memset (&sa, 0, sizeof (sa));
		sa.sa_sigaction = fatal_handler;
		sa.sa_flags = SA_SIGINFO | SA_ONSTACK;
		sigemptyset (&sa.sa_mask);
		for (size_t i = 0; i < NFATAL; i++)
			sigaction (fatal_signals[i], &sa, &previous[i]);
		handlers_installed = 1;
	}
	return 0;
}
