/* Hand-written replacement for the autotools-generated config.h.
 * Used for Android (NDK), iOS and the Linux test build. */
#ifndef SAFETYSTOP_DC_CONFIG_H
#define SAFETYSTOP_DC_CONFIG_H

#define ENABLE_LOGGING 1
#define HAVE_VERSION_SUFFIX 1

#define HAVE_UNISTD_H 1
#define HAVE_SYS_PARAM_H 1
#define HAVE_SYS_SOCKET_H 1
#define HAVE_PTHREAD_H 1
#define HAVE_LOCALTIME_R 1
#define HAVE_GMTIME_R 1
#define HAVE_TIMEGM 1
#define HAVE_STRUCT_TM_TM_GMTOFF 1

#if defined(__APPLE__)
#define HAVE_MACH_MACH_TIME_H 1
#define HAVE_MACH_ABSOLUTE_TIME 1
#else
#define HAVE_CLOCK_GETTIME 1
#endif

#if defined(__linux__)
#define HAVE_LINUX_SERIAL_H 1
#endif

#endif
