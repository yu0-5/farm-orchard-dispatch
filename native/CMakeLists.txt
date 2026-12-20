cmake_minimum_required(VERSION 3.15)
project(OrchardDispatchNative LANGUAGES C CXX)

if(MSVC)
  add_compile_options(/utf-8)
endif()

add_library(orchard_rules
  core/Level.cpp
  core/LayoutRules.cpp
  core/GameSession.cpp
  core/GameController.cpp
  core/Save.cpp
)
target_include_directories(orchard_rules PUBLIC core)
target_compile_features(orchard_rules PUBLIC cxx_std_14)

include(CTest)
if(BUILD_TESTING)
  add_executable(orchard_tests test/GameTests.cpp)
  target_link_libraries(orchard_tests PRIVATE orchard_rules)
  add_test(NAME orchard_rules COMMAND orchard_tests)
endif()

set(COCOS2DX_ROOT "" CACHE PATH "Cocos2d-x v4 SDK containing cocos/ and cmake/")
option(ORCHARD_WAIT_FOR_REFILL "Pause the track until the view settles each refill" OFF)
if(COCOS2DX_ROOT)
  add_subdirectory(cocos)
endif()
