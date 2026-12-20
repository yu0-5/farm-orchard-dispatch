#include "AppDelegate.h"
#include "GameScene.h"
#include "platform/CCGLViewImpl.h"

using namespace cocos2d;

bool AppDelegate::applicationDidFinishLaunching() {
    auto* director = Director::getInstance();
    auto* view = director->getOpenGLView();
    if (!view) {
        view = GLViewImpl::createWithRect("Orchard Dispatch", Rect(0, 0, 390, 760));
        if (!view) return false;
        director->setOpenGLView(view);
    }
    view->setDesignResolutionSize(390, 760, ResolutionPolicy::SHOW_ALL);
    const auto executableDirectory = FileUtils::getInstance()->getDefaultResourceRootPath();
    FileUtils::getInstance()->addSearchPath(executableDirectory);
    director->setAnimationInterval(1.0 / 60.0);
    auto* game = GameScene::create();
    if (!game) return false;
    director->runWithScene(game);
    return true;
}

void AppDelegate::applicationDidEnterBackground() {
    auto* director = Director::getInstance();
    if (auto* game = dynamic_cast<GameScene*>(director->getRunningScene())) game->suspend();
    director->stopAnimation();
}

void AppDelegate::applicationWillEnterForeground() {
    auto* director = Director::getInstance();
    if (auto* game = dynamic_cast<GameScene*>(director->getRunningScene())) game->wake();
    director->startAnimation();
}
