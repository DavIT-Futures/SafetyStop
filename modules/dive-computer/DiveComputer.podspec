Pod::Spec.new do |s|
  s.name           = 'DiveComputer'
  s.version        = '0.1.0'
  s.summary        = 'libdivecomputer bridge for SafetyStop'
  s.description    = 'Downloads dives from Bluetooth LE dive computers using libdivecomputer.'
  s.author         = 'DavIT Futures'
  s.homepage       = 'https://github.com/DavIT-Futures/SafetyStop'
  s.license        = { :type => 'LGPL-2.1-or-later (libdivecomputer)' }
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  dc = 'native/libdivecomputer'

  s.source_files = [
    'ios/**/*.swift',
    'native/core/safetystop_dc.{h,c}',
    'native/core/ss_diag.c',
    'native/core/config/**/*.h',
    "#{dc}/src/*.{c,h}",
    "#{dc}/include/libdivecomputer/*.h",
  ]
  s.exclude_files = ["#{dc}/src/serial_win32.c"]
  # Only the glue header is visible to Swift; libdivecomputer stays internal.
  s.public_header_files = 'native/core/safetystop_dc.h'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) HAVE_CONFIG_H=1',
    'HEADER_SEARCH_PATHS' => [
      '"${PODS_TARGET_SRCROOT}/native/core/config"',
      '"${PODS_TARGET_SRCROOT}/native/core"',
      "\"${PODS_TARGET_SRCROOT}/#{dc}/include\"",
      "\"${PODS_TARGET_SRCROOT}/#{dc}/src\"",
    ].join(' '),
    'GCC_WARN_INHIBIT_ALL_WARNINGS' => 'YES',
  }
end
