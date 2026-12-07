/*
 * SafetyStop dive computer core. See safetystop_dc.h.
 *
 * Links against libdivecomputer (LGPL-2.1-or-later).
 */
#include "safetystop_dc.h"

#include <errno.h>
#include <math.h>
#include <pthread.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/time.h>
#include <time.h>
#include <unistd.h>

#include <libdivecomputer/context.h>
#include <libdivecomputer/descriptor.h>
#include <libdivecomputer/device.h>
#include <libdivecomputer/parser.h>
#include <libdivecomputer/iostream.h>
#include <libdivecomputer/custom.h>
#include <libdivecomputer/ble.h>

#define SS_MAX_CODE 64
#define SS_MAX_NAME 64

/* ------------------------------------------------------------------------ */
/* Packet queue                                                             */
/* ------------------------------------------------------------------------ */

typedef struct ss_packet_t {
	struct ss_packet_t *next;
	size_t size;
	size_t offset;
	unsigned char data[];
} ss_packet_t;

struct ss_session_t {
	ss_callbacks_t cbs;
	char name[SS_MAX_NAME];
	dc_descriptor_t *descriptor;

	pthread_mutex_t lock;
	pthread_cond_t cond;
	ss_packet_t *head;
	ss_packet_t *tail;
	int timeout;   /* ms, negative = infinite */
	int cancelled;

	int pin_state; /* 0 idle, 1 waiting, 2 answered, 3 refused */
	char pincode[16];

	unsigned char accesscode[SS_MAX_CODE];
	size_t accesscode_size;
	unsigned char fingerprint[SS_MAX_CODE];
	size_t fingerprint_size;

	int loglevel;
	dc_device_t *device;
};

static void
ss_log (ss_session_t *s, int level, const char *fmt, ...)
{
	if (level > s->loglevel)
		return;
	char buf[1024];
	va_list ap;
	va_start (ap, fmt);
	vsnprintf (buf, sizeof (buf), fmt, ap);
	va_end (ap);

	static const char *const tags[] = { "-", "E", "W", "I", "D", "D" };
	ss_diag_write (tags[level >= 0 && level <= 5 ? level : 0], buf);

	/* Only warnings and errors go to the app: I/O traces stay in the file. */
	if (s->cbs.log && level <= SS_LOG_WARNING)
		s->cbs.log (s->cbs.userdata, level, buf);
}

static void
ss_deadline (struct timespec *ts, int timeout_ms)
{
	struct timeval now;
	gettimeofday (&now, NULL);
	long long nsec = (long long) now.tv_usec * 1000 + (long long) (timeout_ms % 1000) * 1000000;
	ts->tv_sec = now.tv_sec + timeout_ms / 1000 + (time_t) (nsec / 1000000000);
	ts->tv_nsec = (long) (nsec % 1000000000);
}

/* Wait (lock held) until pred() is true, cancelled or timeout. */
static dc_status_t
ss_wait_locked (ss_session_t *s, int (*pred) (ss_session_t *), int timeout_ms)
{
	struct timespec deadline;
	if (timeout_ms > 0)
		ss_deadline (&deadline, timeout_ms);

	while (!pred (s) && !s->cancelled) {
		if (timeout_ms == 0)
			return DC_STATUS_TIMEOUT;
		if (timeout_ms < 0) {
			pthread_cond_wait (&s->cond, &s->lock);
		} else if (pthread_cond_timedwait (&s->cond, &s->lock, &deadline) == ETIMEDOUT) {
			if (!pred (s))
				return s->cancelled ? DC_STATUS_CANCELLED : DC_STATUS_TIMEOUT;
		}
	}

	return s->cancelled ? DC_STATUS_CANCELLED : DC_STATUS_SUCCESS;
}

static int ss_has_packet (ss_session_t *s) { return s->head != NULL; }
static int ss_pin_done (ss_session_t *s) { return s->pin_state >= 2; }

static void
ss_queue_clear_locked (ss_session_t *s)
{
	ss_packet_t *p = s->head;
	while (p) {
		ss_packet_t *next = p->next;
		free (p);
		p = next;
	}
	s->head = s->tail = NULL;
}

/* ------------------------------------------------------------------------ */
/* Hex helpers                                                              */
/* ------------------------------------------------------------------------ */

static void
ss_to_hex (const unsigned char *data, size_t size, char *out)
{
	static const char digits[] = "0123456789abcdef";
	for (size_t i = 0; i < size; i++) {
		out[2 * i] = digits[data[i] >> 4];
		out[2 * i + 1] = digits[data[i] & 0x0F];
	}
	out[2 * size] = 0;
}

static int
ss_hexval (char c)
{
	if (c >= '0' && c <= '9') return c - '0';
	if (c >= 'a' && c <= 'f') return c - 'a' + 10;
	if (c >= 'A' && c <= 'F') return c - 'A' + 10;
	return -1;
}

static int
ss_from_hex (const char *hex, unsigned char *out, size_t maxsize, size_t *size)
{
	size_t len = hex ? strlen (hex) : 0;
	if (len % 2 != 0 || len / 2 > maxsize)
		return -1;
	for (size_t i = 0; i < len / 2; i++) {
		int hi = ss_hexval (hex[2 * i]), lo = ss_hexval (hex[2 * i + 1]);
		if (hi < 0 || lo < 0)
			return -1;
		out[i] = (unsigned char) ((hi << 4) | lo);
	}
	*size = len / 2;
	return 0;
}

/* ------------------------------------------------------------------------ */
/* Custom iostream callbacks                                                */
/* ------------------------------------------------------------------------ */

static dc_status_t
io_set_timeout (void *ud, int timeout)
{
	ss_session_t *s = ud;
	pthread_mutex_lock (&s->lock);
	s->timeout = timeout;
	pthread_mutex_unlock (&s->lock);
	return DC_STATUS_SUCCESS;
}

static dc_status_t
io_poll (void *ud, int timeout)
{
	ss_session_t *s = ud;
	pthread_mutex_lock (&s->lock);
	dc_status_t rc = ss_wait_locked (s, ss_has_packet, timeout);
	pthread_mutex_unlock (&s->lock);
	return rc;
}

/* BLE is packet oriented: one read returns (at most) one notification. */
static dc_status_t
io_read (void *ud, void *data, size_t size, size_t *actual)
{
	ss_session_t *s = ud;
	if (actual)
		*actual = 0;

	pthread_mutex_lock (&s->lock);
	dc_status_t rc = ss_wait_locked (s, ss_has_packet, s->timeout);
	if (rc != DC_STATUS_SUCCESS) {
		pthread_mutex_unlock (&s->lock);
		return rc;
	}

	ss_packet_t *p = s->head;
	size_t n = p->size - p->offset;
	if (n > size)
		n = size;
	memcpy (data, p->data + p->offset, n);
	p->offset += n;
	if (p->offset >= p->size) {
		s->head = p->next;
		if (!s->head)
			s->tail = NULL;
		free (p);
	}
	pthread_mutex_unlock (&s->lock);

	if (actual)
		*actual = n;
	return DC_STATUS_SUCCESS;
}

static dc_status_t
io_write (void *ud, const void *data, size_t size, size_t *actual)
{
	ss_session_t *s = ud;
	if (actual)
		*actual = 0;
	if (s->cancelled)
		return DC_STATUS_CANCELLED;
	if (s->cbs.write (s->cbs.userdata, data, size) != 0)
		return DC_STATUS_IO;
	if (actual)
		*actual = size;
	return DC_STATUS_SUCCESS;
}

static dc_status_t
io_ioctl (void *ud, unsigned int request, void *data, size_t size)
{
	ss_session_t *s = ud;

	switch (request) {
	case DC_IOCTL_BLE_GET_NAME: {
		size_t len = strlen (s->name);
		if (size < len + 1)
			return DC_STATUS_INVALIDARGS;
		memcpy (data, s->name, len + 1);
		return DC_STATUS_SUCCESS;
	}
	case DC_IOCTL_BLE_GET_ACCESSCODE:
		if (s->accesscode_size == 0)
			return DC_STATUS_UNSUPPORTED;
		if (size != s->accesscode_size) {
			ss_log (s, SS_LOG_WARNING, "Stored access code has the wrong size, ignoring it.");
			return DC_STATUS_UNSUPPORTED;
		}
		memcpy (data, s->accesscode, size);
		return DC_STATUS_SUCCESS;
	case DC_IOCTL_BLE_SET_ACCESSCODE: {
		if (size > SS_MAX_CODE)
			return DC_STATUS_INVALIDARGS;
		memcpy (s->accesscode, data, size);
		s->accesscode_size = size;
		if (s->cbs.accesscode) {
			char hex[2 * SS_MAX_CODE + 1];
			ss_to_hex (data, size, hex);
			s->cbs.accesscode (s->cbs.userdata, hex);
		}
		return DC_STATUS_SUCCESS;
	}
	case DC_IOCTL_BLE_GET_PINCODE: {
		if (!s->cbs.pincode_request)
			return DC_STATUS_UNSUPPORTED;
		pthread_mutex_lock (&s->lock);
		s->pin_state = 1;
		s->pincode[0] = 0;
		pthread_mutex_unlock (&s->lock);

		s->cbs.pincode_request (s->cbs.userdata);

		pthread_mutex_lock (&s->lock);
		dc_status_t rc = ss_wait_locked (s, ss_pin_done, -1);
		int refused = s->pin_state == 3;
		size_t len = strlen (s->pincode);
		if (rc == DC_STATUS_SUCCESS && !refused) {
			if (size < len + 1) {
				rc = DC_STATUS_INVALIDARGS;
			} else {
				memcpy (data, s->pincode, len + 1);
			}
		}
		s->pin_state = 0;
		pthread_mutex_unlock (&s->lock);
		if (refused)
			return DC_STATUS_CANCELLED;
		return rc;
	}
	default:
		return DC_STATUS_UNSUPPORTED;
	}
}

static dc_status_t
io_purge (void *ud, dc_direction_t direction)
{
	ss_session_t *s = ud;
	if (direction & DC_DIRECTION_INPUT) {
		pthread_mutex_lock (&s->lock);
		ss_queue_clear_locked (s);
		pthread_mutex_unlock (&s->lock);
	}
	return DC_STATUS_SUCCESS;
}

static dc_status_t
io_sleep (void *ud, unsigned int ms)
{
	(void) ud;
	usleep ((useconds_t) ms * 1000);
	return DC_STATUS_SUCCESS;
}

static dc_status_t
io_close (void *ud)
{
	(void) ud;
	return DC_STATUS_SUCCESS;
}

/* ------------------------------------------------------------------------ */
/* JSON builder                                                             */
/* ------------------------------------------------------------------------ */

typedef struct ss_buf_t {
	char *data;
	size_t size;
	size_t cap;
	int oom;
} ss_buf_t;

static void
buf_append (ss_buf_t *b, const char *fmt, ...)
{
	if (b->oom)
		return;
	for (;;) {
		size_t avail = b->cap - b->size;
		va_list ap;
		va_start (ap, fmt);
		int n = vsnprintf (b->data ? b->data + b->size : NULL, b->data ? avail : 0, fmt, ap);
		va_end (ap);
		if (n < 0) {
			b->oom = 1;
			return;
		}
		if (b->data && (size_t) n < avail) {
			b->size += (size_t) n;
			return;
		}
		size_t cap = b->cap ? b->cap * 2 : 4096;
		while (cap < b->size + (size_t) n + 1)
			cap *= 2;
		char *data = realloc (b->data, cap);
		if (!data) {
			b->oom = 1;
			return;
		}
		b->data = data;
		b->cap = cap;
	}
}

/* Numbers are printed with '.' as decimal separator regardless of locale. */
static void
buf_number (ss_buf_t *b, double value)
{
	if (!isfinite (value)) {
		buf_append (b, "null");
		return;
	}
	char tmp[64];
	snprintf (tmp, sizeof (tmp), "%.3f", value);
	for (char *p = tmp; *p; p++)
		if (*p == ',')
			*p = '.';
	/* Trim trailing zeros. */
	char *dot = strchr (tmp, '.');
	if (dot) {
		char *end = tmp + strlen (tmp) - 1;
		while (end > dot && *end == '0')
			*end-- = 0;
		if (end == dot)
			*end = 0;
	}
	buf_append (b, "%s", tmp);
}

static void
buf_field_number (ss_buf_t *b, const char *key, double value)
{
	buf_append (b, ",\"%s\":", key);
	buf_number (b, value);
}

/* ------------------------------------------------------------------------ */
/* Dive parsing                                                             */
/* ------------------------------------------------------------------------ */

static const char *
event_name (unsigned int type)
{
	static const char *const names[] = {
		"none", "decostop", "rbt", "ascent", "ceiling", "workload",
		"transmitter", "violation", "bookmark", "surface", "safetystop",
		"gaschange", "safetystop_voluntary", "safetystop_mandatory",
		"deepstop", "ceiling_safetystop", "floor", "divetime", "maxdepth",
		"olf", "po2", "airtime", "rgbm", "heading", "tissuelevel", "gaschange2",
	};
	if (type < sizeof (names) / sizeof (names[0]))
		return names[type];
	return "unknown";
}

static const char *
deco_name (unsigned int type)
{
	switch (type) {
	case DC_DECO_NDL: return "ndl";
	case DC_DECO_SAFETYSTOP: return "safetystop";
	case DC_DECO_DECOSTOP: return "decostop";
	case DC_DECO_DEEPSTOP: return "deepstop";
	default: return "unknown";
	}
}

typedef struct ss_sample_state_t {
	ss_buf_t samples;
	ss_buf_t events;
	int open;
	int nsamples;
	int nevents;
	unsigned int time_ms;
} ss_sample_state_t;

static void
sample_close (ss_sample_state_t *st)
{
	if (st->open) {
		buf_append (&st->samples, "}");
		st->open = 0;
	}
}

static void
sample_cb (dc_sample_type_t type, const dc_sample_value_t *v, void *ud)
{
	ss_sample_state_t *st = ud;
	ss_buf_t *b = &st->samples;

	if (type == DC_SAMPLE_TIME) {
		sample_close (st);
		st->time_ms = v->time;
		buf_append (b, st->nsamples++ ? ",{\"t\":" : "{\"t\":");
		buf_number (b, v->time / 1000.0);
		st->open = 1;
		return;
	}

	if (type == DC_SAMPLE_EVENT) {
		if (v->event.type == SAMPLE_EVENT_NONE)
			return;
		buf_append (&st->events, st->nevents++ ? ",{\"t\":" : "{\"t\":");
		buf_number (&st->events, st->time_ms / 1000.0 + v->event.time);
		buf_append (&st->events, ",\"type\":\"%s\",\"code\":%u,\"flags\":%u,\"value\":%u}",
			event_name (v->event.type), v->event.type, v->event.flags, v->event.value);
		return;
	}

	if (!st->open)
		return; /* Value before the first time sample: ignore. */

	switch (type) {
	case DC_SAMPLE_DEPTH:
		buf_field_number (b, "depth", v->depth);
		break;
	case DC_SAMPLE_TEMPERATURE:
		buf_field_number (b, "temp", v->temperature);
		break;
	case DC_SAMPLE_PRESSURE:
		buf_append (b, ",\"pressure%u\":", v->pressure.tank);
		buf_number (b, v->pressure.value);
		break;
	case DC_SAMPLE_RBT:
		buf_append (b, ",\"rbt\":%u", v->rbt);
		break;
	case DC_SAMPLE_HEARTBEAT:
		buf_append (b, ",\"heartbeat\":%u", v->heartbeat);
		break;
	case DC_SAMPLE_BEARING:
		buf_append (b, ",\"bearing\":%u", v->bearing);
		break;
	case DC_SAMPLE_SETPOINT:
		buf_field_number (b, "setpoint", v->setpoint);
		break;
	case DC_SAMPLE_PPO2:
		buf_field_number (b, "ppo2", v->ppo2.value);
		break;
	case DC_SAMPLE_CNS:
		buf_field_number (b, "cns", v->cns * 100.0);
		break;
	case DC_SAMPLE_DECO:
		buf_append (b, ",\"deco\":{\"type\":\"%s\",\"time\":%u,\"depth\":", deco_name (v->deco.type), v->deco.time);
		buf_number (b, v->deco.depth);
		buf_append (b, ",\"tts\":%u}", v->deco.tts);
		break;
	case DC_SAMPLE_GASMIX:
		buf_append (b, ",\"gasmix\":%u", v->gasmix);
		break;
	default:
		break;
	}
}

static char *
dive_to_json (ss_session_t *s, dc_parser_t *parser, const unsigned char *fp, unsigned int fsize)
{
	ss_buf_t b = {0};
	char hex[2 * SS_MAX_CODE + 1] = "";
	if (fp && fsize <= SS_MAX_CODE)
		ss_to_hex (fp, fsize, hex);

	buf_append (&b, "{\"fingerprint\":\"%s\"", hex);

	dc_datetime_t dt = {0};
	if (dc_parser_get_datetime (parser, &dt) == DC_STATUS_SUCCESS) {
		buf_append (&b, ",\"datetime\":\"%04d-%02d-%02dT%02d:%02d:%02d\"",
			dt.year, dt.month, dt.day, dt.hour, dt.minute, dt.second);
		if (dt.timezone != DC_TIMEZONE_NONE)
			buf_append (&b, ",\"utcOffsetSec\":%d", dt.timezone);
	}

	unsigned int divetime = 0;
	if (dc_parser_get_field (parser, DC_FIELD_DIVETIME, 0, &divetime) == DC_STATUS_SUCCESS)
		buf_append (&b, ",\"durationSec\":%u", divetime);

	double d = 0;
	if (dc_parser_get_field (parser, DC_FIELD_MAXDEPTH, 0, &d) == DC_STATUS_SUCCESS)
		buf_field_number (&b, "maxDepth", d);
	if (dc_parser_get_field (parser, DC_FIELD_AVGDEPTH, 0, &d) == DC_STATUS_SUCCESS)
		buf_field_number (&b, "avgDepth", d);
	if (dc_parser_get_field (parser, DC_FIELD_TEMPERATURE_SURFACE, 0, &d) == DC_STATUS_SUCCESS)
		buf_field_number (&b, "tempSurface", d);
	if (dc_parser_get_field (parser, DC_FIELD_TEMPERATURE_MINIMUM, 0, &d) == DC_STATUS_SUCCESS)
		buf_field_number (&b, "tempMin", d);
	if (dc_parser_get_field (parser, DC_FIELD_TEMPERATURE_MAXIMUM, 0, &d) == DC_STATUS_SUCCESS)
		buf_field_number (&b, "tempMax", d);
	if (dc_parser_get_field (parser, DC_FIELD_ATMOSPHERIC, 0, &d) == DC_STATUS_SUCCESS)
		buf_field_number (&b, "atmospheric", d);

	dc_salinity_t salinity = {0};
	if (dc_parser_get_field (parser, DC_FIELD_SALINITY, 0, &salinity) == DC_STATUS_SUCCESS) {
		buf_append (&b, ",\"water\":\"%s\"", salinity.type == DC_WATER_SALT ? "salt" : "fresh");
		buf_field_number (&b, "waterDensity", salinity.density);
	}

	dc_divemode_t mode = DC_DIVEMODE_OC;
	if (dc_parser_get_field (parser, DC_FIELD_DIVEMODE, 0, &mode) == DC_STATUS_SUCCESS) {
		static const char *const modes[] = { "freedive", "gauge", "oc", "ccr", "scr" };
		buf_append (&b, ",\"diveMode\":\"%s\"", (unsigned) mode < 5 ? modes[mode] : "unknown");
	}

	dc_decomodel_t deco = {0};
	if (dc_parser_get_field (parser, DC_FIELD_DECOMODEL, 0, &deco) == DC_STATUS_SUCCESS) {
		static const char *const models[] = { "none", "buhlmann", "vpm", "rgbm", "dciem" };
		buf_append (&b, ",\"decoModel\":{\"type\":\"%s\",\"conservatism\":%d",
			(unsigned) deco.type < 5 ? models[deco.type] : "unknown", deco.conservatism);
		if (deco.type == DC_DECOMODEL_BUHLMANN && deco.params.gf.high)
			buf_append (&b, ",\"gfLow\":%u,\"gfHigh\":%u", deco.params.gf.low, deco.params.gf.high);
		buf_append (&b, "}");
	}

	unsigned int ngases = 0;
	dc_parser_get_field (parser, DC_FIELD_GASMIX_COUNT, 0, &ngases);
	buf_append (&b, ",\"gasmixes\":[");
	for (unsigned int i = 0; i < ngases; i++) {
		dc_gasmix_t gas = {0};
		if (dc_parser_get_field (parser, DC_FIELD_GASMIX, i, &gas) != DC_STATUS_SUCCESS)
			continue;
		buf_append (&b, i ? ",{\"o2\":" : "{\"o2\":");
		buf_number (&b, gas.oxygen * 100.0);
		buf_append (&b, ",\"he\":");
		buf_number (&b, gas.helium * 100.0);
		buf_append (&b, "}");
	}
	buf_append (&b, "]");

	unsigned int ntanks = 0;
	dc_parser_get_field (parser, DC_FIELD_TANK_COUNT, 0, &ntanks);
	buf_append (&b, ",\"tanks\":[");
	for (unsigned int i = 0; i < ntanks; i++) {
		dc_tank_t tank = {0};
		if (dc_parser_get_field (parser, DC_FIELD_TANK, i, &tank) != DC_STATUS_SUCCESS)
			continue;
		buf_append (&b, i ? ",{" : "{");
		if (tank.gasmix != DC_GASMIX_UNKNOWN)
			buf_append (&b, "\"gasmix\":%u,", tank.gasmix);
		buf_append (&b, "\"volume\":");
		buf_number (&b, tank.volume);
		buf_field_number (&b, "workPressure", tank.workpressure);
		buf_field_number (&b, "beginPressure", tank.beginpressure);
		buf_field_number (&b, "endPressure", tank.endpressure);
		buf_append (&b, "}");
	}
	buf_append (&b, "]");

	ss_sample_state_t st = {0};
	dc_status_t rc = dc_parser_samples_foreach (parser, sample_cb, &st);
	sample_close (&st);
	if (rc != DC_STATUS_SUCCESS)
		ss_log (s, SS_LOG_WARNING, "Parsing samples failed: %s", ss_status_string (rc));

	buf_append (&b, ",\"samples\":[%s]", st.samples.data ? st.samples.data : "");
	buf_append (&b, ",\"events\":[%s]}", st.events.data ? st.events.data : "");
	free (st.samples.data);
	free (st.events.data);

	if (b.oom || st.samples.oom || st.events.oom) {
		free (b.data);
		return NULL;
	}
	return b.data;
}

static int
dive_cb (const unsigned char *data, unsigned int size, const unsigned char *fp, unsigned int fsize, void *ud)
{
	ss_session_t *s = ud;

	dc_parser_t *parser = NULL;
	dc_status_t rc = dc_parser_new (&parser, s->device, data, size);
	if (rc != DC_STATUS_SUCCESS) {
		ss_log (s, SS_LOG_ERROR, "Cannot create parser: %s", ss_status_string (rc));
		return !s->cancelled;
	}

	char *json = dive_to_json (s, parser, fp, fsize);
	dc_parser_destroy (parser);

	if (json) {
		if (s->cbs.dive)
			s->cbs.dive (s->cbs.userdata, json);
		free (json);
	} else {
		ss_log (s, SS_LOG_ERROR, "Out of memory while converting a dive.");
	}

	return !s->cancelled;
}

static void
event_cb (dc_device_t *device, dc_event_type_t event, const void *data, void *ud)
{
	(void) device;
	ss_session_t *s = ud;
	if (event == DC_EVENT_PROGRESS && s->cbs.progress) {
		const dc_event_progress_t *p = data;
		s->cbs.progress (s->cbs.userdata, p->current, p->maximum);
	} else if (event == DC_EVENT_DEVINFO && s->cbs.devinfo) {
		const dc_event_devinfo_t *p = data;
		s->cbs.devinfo (s->cbs.userdata, p->model, p->firmware, p->serial);
	}
}

static int
cancel_cb (void *ud)
{
	ss_session_t *s = ud;
	return s->cancelled;
}

/*
 * libdivecomputer warnings that describe normal behaviour of the supported
 * computers. They are logged as info so they don't show up as problems.
 */
static const char *const benign_warnings[] = {
	/* i330R/i770R store each profile in its own flash block, padded with 0xAA. */
	"Profiles are not continuous",
	"Skipping uninitialized logbook entry",
	/* First connection or re-pairing: the PIN flow follows. */
	"Access denied, no access code",
	"Access denied, invalid access code",
	"Unexpected sample with the same timestamp ignored",
};

static int
ss_effective_level (int level, const char *message)
{
	if (!message)
		return level;
	/* i330R answers 13 ("invalid access code") when it wants a PIN: normal on first pairing. */
	if (level == SS_LOG_ERROR && strstr (message, "Unexpected response code (13)"))
		return SS_LOG_INFO;
	if (level != SS_LOG_WARNING)
		return level;
	for (size_t i = 0; i < sizeof (benign_warnings) / sizeof (benign_warnings[0]); i++) {
		if (strstr (message, benign_warnings[i]))
			return SS_LOG_INFO;
	}
	return level;
}

static void
log_cb (dc_context_t *ctx, dc_loglevel_t level, const char *file, unsigned int line,
	const char *function, const char *message, void *ud)
{
	(void) ctx; (void) file; (void) line;
	ss_session_t *s = ud;
	ss_log (s, ss_effective_level ((int) level, message), "%s: %s", function, message);
}

/* ------------------------------------------------------------------------ */
/* Public API                                                               */
/* ------------------------------------------------------------------------ */

/*
 * Pelagic devices (Aqualung, Oceanic, Apeks, Sherwood) advertise a BLE name
 * made of two letters that encode the model number plus the serial number,
 * e.g. "GD012345" = 0x4744 = Aqualung i330R. libdivecomputer's filter accepts
 * any Pelagic name for every Pelagic descriptor, so pick the exact model.
 */
static int
ss_pelagic_exact (const dc_descriptor_t *desc, const char *name)
{
	unsigned int model = dc_descriptor_get_model (desc);
	char c1 = (char) ((model >> 8) & 0xFF), c2 = (char) (model & 0xFF);
	if (c1 < 'A' || c1 > 'Z' || c2 < 'A' || c2 > 'Z')
		return 0;
	if ((name[0] & ~0x20) != c1 || (name[1] & ~0x20) != c2)
		return 0;
	for (const char *p = name + 2; *p; p++)
		if (*p < '0' || *p > '9')
			return 0;
	return 1;
}

static int
ss_is_pelagic (const dc_descriptor_t *desc)
{
	dc_family_t f = dc_descriptor_get_type (desc);
	return f == DC_FAMILY_OCEANIC_ATOM2 || f == DC_FAMILY_PELAGIC_I330R;
}

static dc_descriptor_t *
ss_find_descriptor (const char *ble_name)
{
	if (!ble_name || strlen (ble_name) < 2)
		return NULL;

	dc_iterator_t *it = NULL;
	if (dc_descriptor_iterator_new (&it, NULL) != DC_STATUS_SUCCESS)
		return NULL;

	dc_descriptor_t *found = NULL, *desc = NULL;
	while (dc_iterator_next (it, &desc) == DC_STATUS_SUCCESS) {
		int match = (dc_descriptor_get_transports (desc) & DC_TRANSPORT_BLE) &&
			dc_descriptor_filter (desc, DC_TRANSPORT_BLE, ble_name);
		if (match && ss_is_pelagic (desc))
			match = ss_pelagic_exact (desc, ble_name);
		if (match) {
			found = desc;
			break;
		}
		dc_descriptor_free (desc);
	}
	dc_iterator_free (it);
	return found;
}

int
ss_identify (const char *ble_name, char *out, size_t outsize)
{
	dc_descriptor_t *desc = ss_find_descriptor (ble_name);
	if (!desc)
		return 0;
	if (out && outsize)
		snprintf (out, outsize, "%s %s", dc_descriptor_get_vendor (desc), dc_descriptor_get_product (desc));
	dc_descriptor_free (desc);
	return 1;
}

ss_session_t *
ss_session_new (const char *ble_name, const ss_callbacks_t *callbacks)
{
	if (!callbacks || !callbacks->write || !ble_name || strlen (ble_name) >= SS_MAX_NAME)
		return NULL;

	dc_descriptor_t *desc = ss_find_descriptor (ble_name);
	if (!desc)
		return NULL;

	ss_session_t *s = calloc (1, sizeof (*s));
	if (!s) {
		dc_descriptor_free (desc);
		return NULL;
	}
	s->cbs = *callbacks;
	strcpy (s->name, ble_name);
	s->descriptor = desc;
	s->timeout = -1;
	s->loglevel = SS_LOG_INFO;
	pthread_mutex_init (&s->lock, NULL);
	pthread_cond_init (&s->cond, NULL);
	return s;
}

int
ss_session_set_accesscode (ss_session_t *s, const char *hex)
{
	if (!s)
		return -1;
	return ss_from_hex (hex, s->accesscode, sizeof (s->accesscode), &s->accesscode_size);
}

int
ss_session_set_fingerprint (ss_session_t *s, const char *hex)
{
	if (!s)
		return -1;
	return ss_from_hex (hex, s->fingerprint, sizeof (s->fingerprint), &s->fingerprint_size);
}

void
ss_session_set_loglevel (ss_session_t *s, ss_loglevel_t level)
{
	if (s)
		s->loglevel = level;
}

void
ss_session_push (ss_session_t *s, const unsigned char *data, size_t size)
{
	if (!s || !data || size == 0)
		return;
	ss_packet_t *p = malloc (sizeof (*p) + size);
	if (!p)
		return;
	p->next = NULL;
	p->size = size;
	p->offset = 0;
	memcpy (p->data, data, size);

	pthread_mutex_lock (&s->lock);
	if (s->tail)
		s->tail->next = p;
	else
		s->head = p;
	s->tail = p;
	pthread_cond_broadcast (&s->cond);
	pthread_mutex_unlock (&s->lock);
}

void
ss_session_set_pincode (ss_session_t *s, const char *pincode)
{
	if (!s)
		return;
	pthread_mutex_lock (&s->lock);
	if (s->pin_state == 1) {
		if (pincode && strlen (pincode) < sizeof (s->pincode)) {
			strcpy (s->pincode, pincode);
			s->pin_state = 2;
		} else {
			s->pin_state = 3;
		}
		pthread_cond_broadcast (&s->cond);
	}
	pthread_mutex_unlock (&s->lock);
}

void
ss_session_cancel (ss_session_t *s)
{
	if (!s)
		return;
	pthread_mutex_lock (&s->lock);
	s->cancelled = 1;
	pthread_cond_broadcast (&s->cond);
	pthread_mutex_unlock (&s->lock);
}

int
ss_session_run (ss_session_t *s)
{
	if (!s)
		return DC_STATUS_INVALIDARGS;

	dc_context_t *ctx = NULL;
	dc_iostream_t *iostream = NULL;
	dc_device_t *device = NULL;
	dc_status_t rc;

	rc = dc_context_new (&ctx);
	if (rc != DC_STATUS_SUCCESS)
		return rc;
	dc_context_set_loglevel (ctx, (dc_loglevel_t) s->loglevel);
	dc_context_set_logfunc (ctx, log_cb, s);

	static const dc_custom_cbs_t io = {
		.set_timeout = io_set_timeout,
		.poll = io_poll,
		.read = io_read,
		.write = io_write,
		.ioctl = io_ioctl,
		.purge = io_purge,
		.sleep = io_sleep,
		.close = io_close,
	};

	rc = dc_custom_open (&iostream, ctx, DC_TRANSPORT_BLE, &io, s);
	if (rc != DC_STATUS_SUCCESS) {
		ss_log (s, SS_LOG_ERROR, "Cannot open the BLE stream: %s", ss_status_string (rc));
		goto out;
	}

	ss_log (s, SS_LOG_INFO, "Opening %s %s (%s)", dc_descriptor_get_vendor (s->descriptor),
		dc_descriptor_get_product (s->descriptor), s->name);

	rc = dc_device_open (&device, ctx, s->descriptor, iostream);
	if (rc != DC_STATUS_SUCCESS) {
		ss_log (s, SS_LOG_ERROR, "Cannot open the device: %s", ss_status_string (rc));
		goto out;
	}
	s->device = device;

	dc_device_set_cancel (device, cancel_cb, s);
	dc_device_set_events (device, DC_EVENT_PROGRESS | DC_EVENT_DEVINFO, event_cb, s);
	if (s->fingerprint_size)
		dc_device_set_fingerprint (device, s->fingerprint, (unsigned int) s->fingerprint_size);

	rc = dc_device_foreach (device, dive_cb, s);
	if (rc != DC_STATUS_SUCCESS)
		ss_log (s, SS_LOG_ERROR, "Download failed: %s", ss_status_string (rc));

out:
	if (device)
		dc_device_close (device);
	s->device = NULL;
	if (iostream)
		dc_iostream_close (iostream);
	dc_context_free (ctx);
	return rc;
}

const char *
ss_status_string (int status)
{
	switch (status) {
	case DC_STATUS_SUCCESS: return "success";
	case DC_STATUS_DONE: return "done";
	case DC_STATUS_UNSUPPORTED: return "unsupported";
	case DC_STATUS_INVALIDARGS: return "invalid arguments";
	case DC_STATUS_NOMEMORY: return "out of memory";
	case DC_STATUS_NODEVICE: return "no device";
	case DC_STATUS_NOACCESS: return "access denied";
	case DC_STATUS_IO: return "input/output error";
	case DC_STATUS_TIMEOUT: return "timeout";
	case DC_STATUS_PROTOCOL: return "protocol error";
	case DC_STATUS_DATAFORMAT: return "data format error";
	case DC_STATUS_CANCELLED: return "cancelled";
	default: return "unknown error";
	}
}

void
ss_session_free (ss_session_t *s)
{
	if (!s)
		return;
	ss_queue_clear_locked (s);
	dc_descriptor_free (s->descriptor);
	pthread_cond_destroy (&s->cond);
	pthread_mutex_destroy (&s->lock);
	free (s);
}
