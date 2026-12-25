Pod::Spec.new do |s|
  s.name           = 'lifecycle-state'
  s.version        = '1.0.0'
  s.summary        = 'Steady clock, call state and the private data folder on iPhone'
  s.license        = { :type => 'Proprietary' }
  s.author         = 'White Pixel Technologies'
  s.homepage       = 'https://whitepixeltechnologies.in'
  s.platforms      = { :ios => '26.0' }
  s.source         = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'CallKit'
  s.source_files   = '**/*.{h,m,mm,swift}'
  s.swift_version  = '5.9'
end
