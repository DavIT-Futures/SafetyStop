/*
 * Host tests for dive computers other than the Aqualung i330R.
 *
 * There is no hardware here, so every Bluetooth LE model that libdivecomputer
 * knows is checked in three ways:
 *
 *   1. Identification: the names the computers advertise over Bluetooth are
 *      mapped to a model of the right protocol family (what the app shows and
 *      which protocol it speaks).
 *   2. Protocol: a download session starts against a fake computer that stays
 *      silent, then against one that answers with garbage, and both end
 *      cleanly when cancelled (no hang, no crash, no memory error).
 *   3. Parser: random, truncated and padded dive records go through the
 *      model's parser and the app's dive -> JSON conversion. The output must
 *      always be valid JSON the app can read.
 *
 * Built with AddressSanitizer and UBSan, so memory errors fail the test.
 * With SS_JSON_OUT=<dir>, dives that parsed into samples are written there
 * for the JavaScript tests (__tests__/nativeDives.test.ts).
 */
#include "safetystop_dc.c"

#include <assert.h>
#include <signal.h>
#include <sys/stat.h>
#include <sys/wait.h>


static int failures = 0;

#define CHECK(cond, ...) do { \
	if (!(cond)) { \
		failures++; \
		printf ("FAIL %s:%d: ", __FILE__, __LINE__); \
		printf (__VA_ARGS__); \
		printf ("\n"); \
	} \
} while (0)

/* ------------------------------------------------------------------------ */
/* Small deterministic random generator                                     */
/* ------------------------------------------------------------------------ */

static unsigned int rng_state = 1;

static unsigned int
rng (void)
{
	rng_state ^= rng_state << 13;
	rng_state ^= rng_state >> 17;
	rng_state ^= rng_state << 5;
	return rng_state;
}

/* ------------------------------------------------------------------------ */
/* Minimal JSON syntax checker                                              */
/* ------------------------------------------------------------------------ */

static const char *json_value (const char *p, int depth);

static const char *
json_ws (const char *p)
{
	while (*p == ' ' || *p == '\n' || *p == '\r' || *p == '\t')
		p++;
	return p;
}

static const char *
json_string (const char *p)
{
	if (*p != '"')
		return NULL;
	for (p++; *p && *p != '"'; p++) {
		if ((unsigned char) *p < 0x20)
			return NULL;
		if (*p == '\\') {
			p++;
			if (!*p || !strchr ("\"\\/bfnrtu", *p))
				return NULL;
		}
	}
	return *p == '"' ? p + 1 : NULL;
}

static const char *
json_number (const char *p)
{
	const char *start = p;
	if (*p == '-')
		p++;
	if (*p == '0')
		p++;
	else if (*p >= '1' && *p <= '9')
		while (*p >= '0' && *p <= '9') p++;
	else
		return NULL;
	if (*p == '.') {
		p++;
		if (!(*p >= '0' && *p <= '9'))
			return NULL;
		while (*p >= '0' && *p <= '9') p++;
	}
	if (*p == 'e' || *p == 'E') {
		p++;
		if (*p == '+' || *p == '-') p++;
		if (!(*p >= '0' && *p <= '9'))
			return NULL;
		while (*p >= '0' && *p <= '9') p++;
	}
	return p > start ? p : NULL;
}

static const char *
json_value (const char *p, int depth)
{
	if (depth > 32)
		return NULL;
	p = json_ws (p);
	if (*p == '{' || *p == '[') {
		char close = *p == '{' ? '}' : ']';
		int object = *p == '{';
		p = json_ws (p + 1);
		if (*p == close)
			return p + 1;
		for (;;) {
			if (object) {
				p = json_string (json_ws (p));
				if (!p) return NULL;
				p = json_ws (p);
				if (*p++ != ':') return NULL;
			}
			p = json_value (p, depth + 1);
			if (!p) return NULL;
			p = json_ws (p);
			if (*p == ',') { p++; continue; }
			if (*p == close) return p + 1;
			return NULL;
		}
	}
	if (*p == '"')
		return json_string (p);
	if (!strncmp (p, "true", 4)) return p + 4;
	if (!strncmp (p, "false", 5)) return p + 5;
	if (!strncmp (p, "null", 4)) return p + 4;
	return json_number (p);
}

static int
json_valid (const char *s)
{
	const char *end = json_value (s, 0);
	return end && *json_ws (end) == 0;
}

static void
test_json_checker (void)
{
	assert (json_valid ("{\"a\":[1,2.5,-3e2,{\"b\":null}],\"c\":\"x\\\"y\"}"));
	assert (!json_valid ("{\"a\":nan}"));
	assert (!json_valid ("{\"a\":1,}"));
	assert (!json_valid ("{\"a\":1.}"));
	assert (!json_valid ("{\"a\":1"));
}

/* ------------------------------------------------------------------------ */
/* Bluetooth names as the computers advertise them                          */
/* ------------------------------------------------------------------------ */

static const char *const BLE_NAMES[] = {
	/* Shearwater (exact names) */
	"Predator", "Petrel", "Petrel 3", "NERD", "NERD 2", "Perdix", "Perdix 2", "Perdix 3",
	"Teric", "Peregrine", "Peregrine TX", "Tern",
	/* Suunto (name + serial) */
	"EON Steel 1234567890", "EON Core 1234567890", "Suunto D5 1234567890", "EON Steel Black 1234567890",
	/* Scubapro / Uwatec */
	"G2", "Aladin", "HUD", "A1", "A2", "G2 TEK", "Galileo 3", "Luna 2.0 AI", "Luna 2.0",
	/* Mares */
	"Mares bluelink pro", "Mares Genius", "Sirius", "Sirius L", "Quad Ci", "Quad2", "Puck4",
	"Puck Lite", "Puck", "Puck Pro U",
	/* Ratio / DiveSystem */
	"DS123456", "IX5M123456", "RATIO-123456",
	/* Heinrichs Weikamp */
	"OSTC+ 12345", "OSTC4 12345", "OSTC 12345", "FROG 12345",
	/* Others */
	"McLean Extreme", "EXCURSION", "Crest-CR4", "CENTAURI", "ALPHA", "COSMIQ", "S1 001234",
	"Freedom 12345", "Liberty 12345", "Tablet12345",
};

typedef struct {
	char name[SS_MAX_NAME];
} ss_name_t;

/* Candidate advertised names for one descriptor. */
static size_t
names_for (const dc_descriptor_t *desc, ss_name_t *out, size_t max)
{
	size_t n = 0;
	dc_family_t family = dc_descriptor_get_type (desc);
	unsigned int model = dc_descriptor_get_model (desc);

	if (family == DC_FAMILY_OCEANIC_ATOM2 || family == DC_FAMILY_PELAGIC_I330R) {
		char c1 = (char) ((model >> 8) & 0xFF), c2 = (char) (model & 0xFF);
		if (c1 >= 'A' && c1 <= 'Z' && c2 >= 'A' && c2 <= 'Z')
			snprintf (out[n++].name, SS_MAX_NAME, "%c%c012345", c1, c2);
		return n;
	}
	if (family == DC_FAMILY_CRESSI_GOA) {
		snprintf (out[n++].name, SS_MAX_NAME, "%x_0A1B2C", model);
		return n;
	}
	if (family == DC_FAMILY_HALCYON_SYMBIOS) {
		snprintf (out[n++].name, SS_MAX_NAME, "H%02u123456", model);
		return n;
	}
	for (size_t i = 0; i < sizeof (BLE_NAMES) / sizeof (BLE_NAMES[0]) && n < max; i++)
		snprintf (out[n++].name, SS_MAX_NAME, "%s", BLE_NAMES[i]);
	return n;
}

static int
is_ble (const dc_descriptor_t *desc)
{
	return (dc_descriptor_get_transports (desc) & DC_TRANSPORT_BLE) != 0;
}

/* Every BLE descriptor, in libdivecomputer's order. */
static dc_descriptor_t *descs[512];
static size_t ndescs = 0;

static void
load_descriptors (void)
{
	dc_iterator_t *it = NULL;
	assert (dc_descriptor_iterator_new (&it, NULL) == DC_STATUS_SUCCESS);
	dc_descriptor_t *desc = NULL;
	while (dc_iterator_next (it, &desc) == DC_STATUS_SUCCESS) {
		if (is_ble (desc) && ndescs < 512)
			descs[ndescs++] = desc;
		else
			dc_descriptor_free (desc);
	}
	dc_iterator_free (it);
	printf ("%zu Bluetooth LE models\n", ndescs);
	CHECK (ndescs >= 100, "expected at least 100 BLE models, got %zu", ndescs);
}

static void
test_identify (void)
{
	printf ("\n== Identification by Bluetooth name ==\n");
	int reachable = 0, exact = 0;
	for (size_t i = 0; i < ndescs; i++) {
		const dc_descriptor_t *d = descs[i];
		ss_name_t names[64];
		size_t n = names_for (d, names, 64);
		int found = 0, found_exact = 0;
		for (size_t k = 0; k < n; k++) {
			if (!dc_descriptor_filter ((dc_descriptor_t *) d, DC_TRANSPORT_BLE, names[k].name))
				continue;
			dc_descriptor_t *got = ss_find_descriptor (names[k].name);
			CHECK (got != NULL, "%s %s: name \"%s\" not identified", dc_descriptor_get_vendor (d), dc_descriptor_get_product (d), names[k].name);
			if (!got)
				continue;
			CHECK (dc_descriptor_get_type (got) == dc_descriptor_get_type (d),
				"%s %s: name \"%s\" identified as %s %s of another protocol family",
				dc_descriptor_get_vendor (d), dc_descriptor_get_product (d), names[k].name,
				dc_descriptor_get_vendor (got), dc_descriptor_get_product (got));
			found = 1;
			if (!strcmp (dc_descriptor_get_vendor (got), dc_descriptor_get_vendor (d)) &&
				!strcmp (dc_descriptor_get_product (got), dc_descriptor_get_product (d)))
				found_exact = 1;
			char label[128] = "";
			assert (ss_identify (names[k].name, label, sizeof (label)) == 1);
			CHECK (strlen (label) > 0, "empty label for %s", names[k].name);
			dc_descriptor_free (got);
		}
		CHECK (found, "%s %s (family %d): no Bluetooth name reaches this model",
			dc_descriptor_get_vendor (d), dc_descriptor_get_product (d), dc_descriptor_get_type (d));
		reachable += found;
		exact += found_exact;
		if (found && !found_exact)
			printf ("  note: %s %s is shown as another model of the same family\n",
				dc_descriptor_get_vendor (d), dc_descriptor_get_product (d));
	}
	printf ("reachable: %d/%zu, shown with their own name: %d\n", reachable, ndescs, exact);

	/* Names that are not dive computers. */
	static const char *const others[] = { "", "A", "Galaxy Buds", "JBL Flip 5", "Mi Band 6", "GDX12345", "Petrel X", "Pixel 8" };
	for (size_t i = 0; i < sizeof (others) / sizeof (others[0]); i++) {
		char label[128] = "";
		CHECK (ss_identify (others[i], label, sizeof (label)) == 0, "\"%s\" identified as %s", others[i], label);
	}
	/* Too long for a session. */
	char longname[200];
	memset (longname, 'A', sizeof (longname) - 1);
	longname[sizeof (longname) - 1] = 0;
	ss_callbacks_t cbs = { .write = NULL };
	CHECK (ss_session_new (longname, &cbs) == NULL, "session for a 199 char name");
}

/* ------------------------------------------------------------------------ */
/* Protocol: silent and garbage-talking fake computers                      */
/* ------------------------------------------------------------------------ */

typedef struct {
	ss_session_t *session;
	int garbage;
	int writes;
	int dives;
	int cancel_ms;
} fake_t;

static fake_t *fake;

static int
fake_write (void *ud, const unsigned char *data, size_t size)
{
	(void) data; (void) size;
	fake_t *f = ud;
	f->writes++;
	if (f->garbage) {
		unsigned char pkt[20];
		size_t n = 1 + rng () % sizeof (pkt);
		for (size_t i = 0; i < n; i++)
			pkt[i] = (unsigned char) rng ();
		/* Echo the command byte sometimes, like a real answer would. */
		if (size && rng () % 2)
			pkt[0] = data[0];
		ss_session_push (f->session, pkt, n);
	}
	return 0;
}

static void
fake_dive (void *ud, const char *json)
{
	fake_t *f = ud;
	f->dives++;
	CHECK (json_valid (json), "invalid dive JSON from a download: %.200s", json);
}

static void
fake_log (void *ud, int level, const char *msg)
{
	(void) ud; (void) level; (void) msg;
}

static void
fake_pin (void *ud)
{
	fake_t *f = ud;
	ss_session_set_pincode (f->session, NULL);
}

static void *
fake_canceller (void *arg)
{
	fake_t *f = arg;
	usleep ((useconds_t) f->cancel_ms * 1000);
	ss_session_cancel (f->session);
	return NULL;
}

static void
on_alarm (int sig)
{
	(void) sig;
	static const char msg[] = "FAIL: a download session did not stop after cancel\n";
	write (1, msg, sizeof (msg) - 1);
	_exit (2);
}

/* Families whose download cannot even start over the app's BLE bridge. */
static dc_family_t cannot_start[64];
static int ncannot_start = 0;

static void
run_fake (const dc_descriptor_t *d, const char *name, int garbage)
{
	fake_t f = { .garbage = garbage, .cancel_ms = garbage ? 400 : 150 };
	ss_callbacks_t cbs = {
		.userdata = &f,
		.write = fake_write,
		.dive = fake_dive,
		.log = fake_log,
		.pincode_request = fake_pin,
	};
	f.session = ss_session_new (name, &cbs);
	CHECK (f.session != NULL, "no session for %s", name);
	if (!f.session)
		return;
	fake = &f;
	ss_session_set_loglevel (f.session, SS_LOG_ERROR);

	pthread_t t;
	pthread_create (&t, NULL, fake_canceller, &f);
	alarm (30);
	int rc = ss_session_run (f.session);
	alarm (0);
	pthread_join (t, NULL);
	printf ("  %-12s %-22s %-24s writes=%-4d dives=%d rc=%d (%s)\n", garbage ? "garbage" : "silent",
		dc_descriptor_get_vendor (d), name, f.writes, f.dives, rc, ss_status_string (rc));
	CHECK (rc != DC_STATUS_SUCCESS || garbage, "%s: silent computer gave success", name);
	if (!garbage && rc == DC_STATUS_UNSUPPORTED && ncannot_start < 64)
		cannot_start[ncannot_start++] = dc_descriptor_get_type (d);
	ss_session_free (f.session);
}

static void
test_protocols (void)
{
	printf ("\n== Protocol start against fake computers (one model per family) ==\n");
	signal (SIGALRM, on_alarm);
	dc_family_t seen[64];
	int families = 0;
	for (size_t i = 0; i < ndescs; i++) {
		const dc_descriptor_t *d = descs[i];
		dc_family_t fam = dc_descriptor_get_type (d);
		int dup = 0;
		for (int k = 0; k < families; k++)
			dup |= seen[k] == fam;
		if (dup || families >= 64)
			continue;
		ss_name_t names[64];
		size_t n = names_for (d, names, 64);
		const char *name = NULL;
		for (size_t k = 0; k < n && !name; k++) {
			if (!dc_descriptor_filter ((dc_descriptor_t *) d, DC_TRANSPORT_BLE, names[k].name))
				continue;
			dc_descriptor_t *got = ss_find_descriptor (names[k].name);
			if (got && dc_descriptor_get_type (got) == dc_descriptor_get_type (d))
				name = names[k].name;
			dc_descriptor_free (got);
		}
		if (!name)
			continue;
		seen[families++] = fam;
		run_fake (d, name, 0);
		for (unsigned int seed = 1; seed <= 3; seed++) {
			rng_state = seed * 2654435761u;
			run_fake (d, name, 1);
		}
	}
	printf ("families tested: %d\n", families);
	/*
	 * Cressi needs DC_IOCTL_BLE_CHARACTERISTIC_READ (model and firmware are
	 * read from extra GATT characteristics), which the app's bridge does not
	 * offer, so the app lists Cressi as unsupported. Any other family here is
	 * a new problem.
	 */
	for (int k = 0; k < ncannot_start; k++)
		CHECK (cannot_start[k] == DC_FAMILY_CRESSI_GOA, "family %d cannot start a download over BLE", cannot_start[k]);
	CHECK (ncannot_start == 1, "expected only Cressi to be unable to start, got %d families", ncannot_start);
	CHECK (families >= 15, "expected at least 15 protocol families, got %d", families);
}

/* ------------------------------------------------------------------------ */
/* Parser: odd dive records through dive_to_json                            */
/* ------------------------------------------------------------------------ */

static const char *json_out = NULL;
static int json_written = 0;

static void
parse_one (dc_context_t *ctx, ss_session_t *dummy, const dc_descriptor_t *d, const unsigned char *data, size_t size, const char *what)
{
	fprintf (stderr, "input: %s, %zu bytes\n", what, size);
	dc_parser_t *parser = NULL;
	dc_status_t rc = dc_parser_new2 (&parser, ctx, (dc_descriptor_t *) d, data, size);
	if (rc != DC_STATUS_SUCCESS)
		return;
	static const unsigned char fp[4] = { 0xde, 0xad, 0xbe, 0xef };
	char *json = dive_to_json (dummy, parser, fp, sizeof (fp));
	dc_parser_destroy (parser);
	CHECK (json != NULL, "%s %s: no JSON (%s, %zu bytes)", dc_descriptor_get_vendor (d), dc_descriptor_get_product (d), what, size);
	if (!json)
		return;
	CHECK (json_valid (json), "%s %s: invalid JSON (%s, %zu bytes): %.300s", dc_descriptor_get_vendor (d), dc_descriptor_get_product (d), what, size, json);
	CHECK (!strncmp (json, "{\"fingerprint\":\"deadbeef\"", 25), "fingerprint missing: %.80s", json);
	if (json_out && json_written < 3 && strstr (json, "\"depth\":") && json_valid (json)) {
		char path[512];
		snprintf (path, sizeof (path), "%s/%s_%s_%d.json", json_out, dc_descriptor_get_vendor (d), dc_descriptor_get_product (d), json_written++);
		for (char *c = path + strlen (json_out) + 1; *c; c++)
			if (*c == ' ' || *c == '/' || *c == '+')
				*c = '_';
		FILE *f = fopen (path, "w");
		if (f) {
			fprintf (f, "{\"computer\":\"%s %s\",\"input\":\"%s\",\"dive\":%s}\n", dc_descriptor_get_vendor (d), dc_descriptor_get_product (d), what, json);
			fclose (f);
		}
	}
	free (json);
}

/* Every input kind for one model. Runs in a child process. */
static unsigned long
parse_model (const dc_descriptor_t *d, size_t index)
{
	dc_context_t *ctx = NULL;
	assert (dc_context_new (&ctx) == DC_STATUS_SUCCESS);
	dc_context_set_loglevel (ctx, DC_LOGLEVEL_NONE);
	ss_session_t dummy = { .loglevel = 0 };

	static unsigned char buf[16384];
	static const size_t sizes[] = { 0, 1, 7, 16, 32, 64, 100, 128, 256, 512, 1024, 2048, 4096, 8192, 16384 };
	unsigned long runs = 0;
	rng_state = 0x9e3779b9u + (unsigned int) index;
	for (size_t s = 0; s < sizeof (sizes) / sizeof (sizes[0]); s++) {
		size_t size = sizes[s];
		memset (buf, 0x00, size);
		parse_one (ctx, &dummy, d, buf, size, "zeros");
		memset (buf, 0xFF, size);
		parse_one (ctx, &dummy, d, buf, size, "0xFF");
		memset (buf, 0xAA, size); /* Pelagic flash padding */
		parse_one (ctx, &dummy, d, buf, size, "0xAA");
		for (int r = 0; r < 6; r++) {
			for (size_t k = 0; k < size; k++)
				buf[k] = (unsigned char) rng ();
			parse_one (ctx, &dummy, d, buf, size, "random");
			/* Mostly small values: looks more like real depth and time data. */
			for (size_t k = 0; k < size; k++)
				buf[k] = (unsigned char) (rng () % 8 == 0 ? rng () : rng () % 4);
			parse_one (ctx, &dummy, d, buf, size, "small");
			runs += 2;
		}
		runs += 3;
	}
	dc_context_free (ctx);
	return runs;
}

/*
 * libdivecomputer parsers that crash on malformed records (upstream code; on
 * a real download the record comes from the computer's own memory):
 *  - Scubapro/Uwatec and Ratio read the header of an empty (0 byte) record
 *    through a NULL pointer. A download never hands over an empty dive.
 *  - i330R/DSX divide by the sample interval stored in the record; a random
 *    record can have 0 there. Integer division by zero does not trap on ARM
 *    phones (the result is 0), only on x86 where this test runs.
 * Listed so a libdivecomputer update that fixes or adds one is noticed.
 */
static const struct { dc_family_t family; const char *input; } KNOWN_PARSER_CRASHES[] = {
	{ DC_FAMILY_UWATEC_SMART, "zeros, 0 bytes" },
	{ DC_FAMILY_DIVESYSTEM_IDIVE, "zeros, 0 bytes" },
	{ DC_FAMILY_PELAGIC_I330R, "oceanic_atom2_parser_samples_foreach" },
};

static void
test_parsers (void)
{
	printf ("\n== Parsers with random, empty and padded dive records (every model) ==\n");
	int crashed = 0;
	for (size_t i = 0; i < ndescs; i++) {
		const dc_descriptor_t *d = descs[i];
		char log[128];
		snprintf (log, sizeof (log), "/tmp/ss_parser_%zu.log", i);
		pid_t pid = fork ();
		if (pid == 0) {
			FILE *e = freopen (log, "w", stderr);
			(void) e;
			setvbuf (stderr, NULL, _IONBF, 0);
			json_written = 0;
			failures = 0;
			unsigned long runs = parse_model (d, i);
			_exit (failures ? 1 : runs > 0 ? 0 : 1);
		}
		int status = 0;
		waitpid (pid, &status, 0);
		if (WIFEXITED (status) && WEXITSTATUS (status) == 0)
			continue;
		/* Where did it crash? First two stack frames of the sanitizer report. */
		char where[256] = "?";
		FILE *f = fopen (log, "r");
		if (f) {
			char line[512];
			char input[128] = "";
			int frames = 0;
			where[0] = 0;
			while (fgets (line, sizeof (line), f) && frames < 2) {
				if (!strncmp (line, "input: ", 7)) {
					snprintf (input, sizeof (input), "%s", line + 7);
					input[strcspn (input, "\n")] = 0;
					continue;
				}
				char *in = strstr (line, " in ");
				if (strstr (line, "    #") && in) {
					char fn[128] = "";
					sscanf (in + 4, "%127s", fn);
					strncat (where, frames ? " < " : "", sizeof (where) - strlen (where) - 1);
					strncat (where, fn, sizeof (where) - strlen (where) - 1);
					frames++;
				}
			}
			fclose (f);
			strncat (where, " [", sizeof (where) - strlen (where) - 1);
			strncat (where, input, sizeof (where) - strlen (where) - 1);
			strncat (where, "]", sizeof (where) - strlen (where) - 1);
		}
		dc_family_t fam = dc_descriptor_get_type (d);
		int known = 0;
		for (size_t k = 0; k < sizeof (KNOWN_PARSER_CRASHES) / sizeof (KNOWN_PARSER_CRASHES[0]); k++)
			known |= KNOWN_PARSER_CRASHES[k].family == fam && strstr (where, KNOWN_PARSER_CRASHES[k].input) != NULL;
		int ours = strstr (where, "dive_to_json") == where || strstr (where, "sample_cb") == where || strstr (where, "buf_") == where;
		printf ("  %s %s %s (family %d): %s\n", known && !ours ? "known upstream crash:" : "CRASH:",
			dc_descriptor_get_vendor (d), dc_descriptor_get_product (d), fam, where);
		CHECK (known && !ours, "%s %s: parser crashed in %s", dc_descriptor_get_vendor (d), dc_descriptor_get_product (d), where);
		crashed++;
	}
	printf ("models: %zu, parser crashes on malformed data: %d\n", ndescs, crashed);
}

/* ------------------------------------------------------------------------ */
/* JSON number formatting                                                   */
/* ------------------------------------------------------------------------ */

static void
test_numbers (void)
{
	static const struct { double v; const char *s; } cases[] = {
		{ 0, "0" }, { 1, "1" }, { 1.5, "1.5" }, { 12.345, "12.345" }, { 12.3456, "12.346" },
		{ -3.2, "-3.2" }, { 100, "100" }, { 0.0004, "0" }, { 1e9, "1000000000" },
		{ NAN, "null" }, { INFINITY, "null" }, { -INFINITY, "null" },
	};
	for (size_t i = 0; i < sizeof (cases) / sizeof (cases[0]); i++) {
		ss_buf_t b = {0};
		buf_number (&b, cases[i].v);
		CHECK (b.data && !strcmp (b.data, cases[i].s), "buf_number(%g) = %s, want %s", cases[i].v, b.data, cases[i].s);
		free (b.data);
	}
	/* -0.0004 rounds to "-0", which is still valid JSON. */
	ss_buf_t b = {0};
	buf_number (&b, -0.0004);
	CHECK (b.data && json_valid (b.data), "buf_number(-0.0004) = %s", b.data);
	free (b.data);

	/* Hex helpers used for access codes and fingerprints. */
	unsigned char out[8];
	size_t n = 0;
	CHECK (ss_from_hex ("00ff10Ab", out, sizeof (out), &n) == 0 && n == 4 && out[1] == 0xFF && out[3] == 0xAB, "hex decode");
	CHECK (ss_from_hex ("abc", out, sizeof (out), &n) != 0, "odd hex accepted");
	CHECK (ss_from_hex ("zz", out, sizeof (out), &n) != 0, "bad hex accepted");
	CHECK (ss_from_hex ("00112233445566778899", out, sizeof (out), &n) != 0, "hex longer than the buffer accepted");
	char hex[17];
	ss_to_hex ((const unsigned char *) "\x01\xab\xff", 3, hex);
	CHECK (!strcmp (hex, "01abff"), "hex encode: %s", hex);
}

int
main (void)
{
	setvbuf (stdout, NULL, _IONBF, 0);
	json_out = getenv ("SS_JSON_OUT");
	if (json_out)
		mkdir (json_out, 0755);

	test_json_checker ();
	test_numbers ();
	load_descriptors ();
	test_identify ();
	test_protocols ();
	test_parsers ();

	for (size_t i = 0; i < ndescs; i++)
		dc_descriptor_free (descs[i]);

	if (failures) {
		printf ("\n%d check(s) failed\n", failures);
		return 1;
	}
	printf ("\nOK\n");
	return 0;
}
