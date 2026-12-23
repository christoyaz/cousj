Pod::Spec.new do |s|
  s.name           = 'ChipImage'
  s.version        = '1.0.0'
  s.summary        = 'Draws the map chips in the phone\'s own font'
  s.description    = 'Local module of CoUSJ (design 07 §6.4)'
  s.license        = 'UNLICENSED'
  s.author         = 'CoUSJ'
  s.homepage       = 'https://github.com/christoyaz/cousj'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/christoyaz/cousj.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }

  s.source_files = '**/*.swift'
end
