#pragma once

#include "GameController.h"
#include "cocos2d.h"
#include <functional>
#include <map>

class GameScene final : public cocos2d::Scene, public orchard::GameView {
public:
    CREATE_FUNC(GameScene);
    bool init() override;
    void update(float delta) override;
    void onExit() override;
    void suspend();
    void wake();

private:
    enum class Overlay { None, Pause, Won, Stalled, Lost };
    struct Button {
        cocos2d::Rect area;
        std::function<void()> press;
    };
    struct Animation {
        orchard::Event event;
        orchard::Tick start;
        bool waiting;
    };

    void loadLevel(int level, bool restart = false);
    void save() const;
    void show(const orchard::GameSession& session, int queuedVehicle) override;
    void play(const orchard::Event& event, bool waitsForView) override;
    void settleAnimations() override;
    void reportDispatch(int vehicle, orchard::DispatchResult outcome) override;
    void selectTruck(int vehicle);
    bool press(cocos2d::Vec2 point);
    void drawBackground();
    void drawOrchard(const orchard::GameSession& session);
    void drawTrucks(const orchard::GameSession& session, int queuedVehicle);
    void drawHud(const orchard::GameSession& session);
    void drawOverlay(const orchard::GameSession& session);
    void sprite(const std::string& key, const std::string& asset, cocos2d::Vec2 position,
                cocos2d::Size bounds, int z, float angle = 0, int shade = 255);
    void label(const std::string& key, const std::string& text, cocos2d::Vec2 position, int size,
               int z = 20, cocos2d::Color3B color = cocos2d::Color3B(36, 65, 40));
    void button(const std::string& key, const std::string& text, cocos2d::Rect area,
                std::function<void()> press, bool enabled = true);

    std::unique_ptr<orchard::GameController> controller_;
    cocos2d::DrawNode* scenery_ = nullptr;
    cocos2d::DrawNode* geometry_ = nullptr;
    cocos2d::DrawNode* modal_ = nullptr;
    std::map<std::string, cocos2d::Sprite*> sprites_;
    std::map<std::string, cocos2d::Label*> labels_;
    std::vector<Button> buttons_;
    std::vector<Animation> animations_;
    int levelIndex_ = 0;
    int generation_ = 0;
    int blocked_ = -1;
    bool targeting_ = false;
    bool suspended_ = false;
    bool dirty_ = true;
    Overlay overlay_ = Overlay::None;
    std::string feedback_;
    orchard::Tick clock_ = 0;
    orchard::Tick lastSaved_ = 0;
    double fractional_ = 0;
};
