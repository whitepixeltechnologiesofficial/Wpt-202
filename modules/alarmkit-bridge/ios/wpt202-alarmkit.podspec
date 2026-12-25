Pod::Spec.new do |s|
  s.name           = 'wpt202-alarmkit'
  s.version        = '1.0.0'
  s.summary        = 'iPhone alarms through AlarmKit'
  s.license        = { :type => 'Proprietary' }
  s.author         = 'White Pixel Technologies'
  s.homepage       = 'https://whitepixeltechnologies.in'
  s.platforms      = { :ios => '26.0' }
  s.source         = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'AlarmKit', 'ActivityKit', 'AppIntents', 'SwiftUI'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files   = '**/*.{h,m,mm,swift}'
  s.swift_version  = '5.9'
end
