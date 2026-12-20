#include "AppDelegate.h"

#if CC_TARGET_PLATFORM == CC_PLATFORM_WIN32
#include <windows.h>

int WINAPI WinMain(HINSTANCE, HINSTANCE, LPSTR, int) {
#else
int main() {
#endif
    AppDelegate app;
    return cocos2d::Application::getInstance()->run();
}
