#include "GameScene.h"
#include "Save.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <utility>

using namespace cocos2d;
using namespace orchard;

namespace {
constexpr float Pi = 3.14159265f;
constexpr float ArcStart = -.68f;
constexpr float ArcSweep = -2 * Pi + 1.36f;
constexpr float Scale = .71f;
const Color4F Cream(.98f, .94f, .80f, 1);
const Color4F Field(.82f, .88f, .64f, 1);
const Color4F Green(.29f, .47f, .24f, 1);
const Color4F Amber(.89f, .65f, .32f, 1);
const Rect Parking(16, 84, 358, 185);

float clamp(float value) { return std::min(1.f, std::max(0.f, value)); }

Vec2 arc(float angle) { return {348 + 177 * std::cos(angle), 249 + 112 * std::sin(angle)}; }

float angleAt(float fraction) {
    static const auto lengths = [] {
        std::array<float, 241> result{};
        for (int index = 1; index <= 240; ++index) {
            const auto first = arc(ArcStart + ArcSweep * (index - 1) / 240);
            const auto second = arc(ArcStart + ArcSweep * index / 240);
            result[index] = result[index - 1] + first.distance(second);
        }
        return result;
    }();
    if (fraction <= 0) return ArcStart;
    if (fraction >= 1) return ArcStart + ArcSweep;
    const float target = fraction * lengths.back();
    const auto upper = std::lower_bound(lengths.begin() + 1, lengths.end(), target);
    const auto index = static_cast<int>(upper - lengths.begin());
    const float part = (target - lengths[index-1]) / (lengths[index] - lengths[index-1]);
    return ArcStart + ArcSweep * (index - 1 + part) / 240;
}

Vec2 screen(Vec2 point) { return {195 + (249 - point.y) * Scale, 354 + (550 - point.x) * Scale}; }

Vec2 path(float time) {
    if (time >= .1f && time <= .9f) return screen(arc(angleAt((time - .1f) / .8f)));
    const bool entry = time < .1f;
    const auto end = arc(ArcStart + (entry ? 0 : ArcSweep));
    const float part = clamp(entry ? time / .1f : (1 - time) / .1f);
    const auto outside = Vec2(569, end.y + (entry ? -11 : 11));
    const auto control = Vec2(end.x + 45, outside.y);
    return screen(outside.lerp(control, part).lerp(control.lerp(end, part), part));
}

struct Roadside {
    Vec2 point;
    Vec2 normal;
    Vec2 tangent;
    float width = 94;
};

Roadside roadside(float fraction) {
    const float angle = angleAt(fraction);
    const auto normal = Vec2(std::cos(angle) / 177, std::sin(angle) / 112).getNormalized();
    return {arc(angle), normal, {-normal.y, normal.x}, 94};
}

Roadside trayAt(int id) {
    static const int radial[] = {24,18,20,24,26,24,22,18,25};
    static const int side[] = {-28,29,-27,32,-25,-27,32,-29,24};
    const int group = id % 9;
    const float shift = id >= 9 ? 0 : (group == 3 ? .01f : group == 5 ? -.01f : 0);
    auto result = roadside((group + .5f) / 9 + shift);
    result.point += result.normal * (58 + (id >= 9 ? radial[group] : 0));
    if (id >= 9) result.point += result.tangent * side[group];
    if (group == 4) result.width = 120;
    return result;
}

Vec2 fruitAt(int sector, int sectors, int card, float depth) {
    if (card < 0) {
        const auto position = roadside((sector + .5f) / sectors);
        return screen(position.point + position.normal * (43 + depth * 29));
    }
    const auto tray = trayAt(card);
    return screen(tray.point + tray.normal * ((depth - .5f) * 26) +
                  tray.tangent * ((1 - sector % 3) * (tray.width - 10) / 3));
}

Vec2 center(Rect rect) { return {rect.getMidX(), rect.getMidY()}; }

void box(DrawNode* draw, Rect area, Color4F color) {
    draw->drawSolidRect(area.origin, area.origin + Vec2(area.size.width, area.size.height), color);
}

std::string fruitAsset(Color color) { return "fruit-" + std::string(colorKey(color)) + ".webp"; }
std::string truckAsset(const TruckSpec& truck) {
    return "truck-" + std::string(colorKey(truck.color)) + "-" + std::to_string(truck.length()) + ".webp";
}

std::string saveKey(const Level& level) {
#if ORCHARD_WAIT_FOR_REFILL
    return "orchard.native.wait." + level.id;
#else
    return "orchard.native." + level.id;
#endif
}

float routeProgress(const TruckState& truck, Tick now) {
    return truck.status == TruckStatus::Running ? clamp(float(now - truck.start) / LapTime) : 1;
}

float routeAngle(float progress) {
    const Vec2 direction = path(std::min(1.f, progress + .003f)) - path(std::max(0.f, progress - .003f));
    return std::atan2(direction.x, direction.y) * 180 / Pi;
}
}

bool GameScene::init() {
    if (!Scene::init()) return false;
    addChild(LayerColor::create(Color4B(223, 234, 191, 255)), -10);
    scenery_ = DrawNode::create();
    geometry_ = DrawNode::create();
    modal_ = DrawNode::create();
    addChild(scenery_, -2);
    addChild(geometry_, 0);
    addChild(modal_, 30);
    drawBackground();
    auto* touch = EventListenerTouchOneByOne::create();
    touch->setSwallowTouches(true);
    touch->onTouchBegan = [this](Touch* input, cocos2d::Event*) { return press(input->getLocation()); };
    _eventDispatcher->addEventListenerWithSceneGraphPriority(touch, this);
    const int initial = UserDefault::getInstance()->getIntegerForKey("orchard.native.level", 0);
    loadLevel(initial >= 0 && initial < static_cast<int>(levels().size()) ? initial : 0);
    scheduleUpdate();
    return true;
}

void GameScene::drawBackground() {
    auto* meadow = Sprite::create("assets/meadow.webp");
    if (meadow) {
        meadow->setPosition(195, 530);
        meadow->setScaleX(374 / meadow->getContentSize().width);
        meadow->setScaleY(360 / meadow->getContentSize().height);
        addChild(meadow, -3);
    }
    const auto road = [&](float radius, Color4F color) {
        for (int index = 1; index <= 140; ++index) {
            scenery_->drawSegment(path(float(index - 1) / 140), path(float(index) / 140), radius, color);
        }
    };
    road(18, Cream);
    road(15, Color4F(.34f, .41f, .33f, 1));
    for (int index = 0; index < 45; ++index) {
        scenery_->drawSegment(path(index / 45.f), path((index + .45f) / 45), .65f, Cream);
    }
}

void GameScene::loadLevel(int level, bool restart) {
    if (controller_ && !restart) save();
    levelIndex_ = level;
    overlay_ = Overlay::None;
    blocked_ = -1;
    targeting_ = false;
    feedback_ = level == 0 ? u8"先点红色货车" : u8"点货车，沿路收同色果蔬";
    animations_.clear();
    for (auto& pair : sprites_) if (pair.second) pair.second->removeFromParent();
    sprites_.clear();
#if ORCHARD_WAIT_FOR_REFILL
    constexpr auto mode = RefillClock::WaitForView;
#else
    constexpr auto mode = RefillClock::Continuous;
#endif
    controller_ = std::make_unique<GameController>(levels()[level], *this, mode, ++generation_);
    UserDefault::getInstance()->setIntegerForKey("orchard.native.level", levelIndex_);
    Snapshot state;
    int queue = -1;
    if (!restart && decodeSave(UserDefault::getInstance()->getStringForKey(saveKey(levels()[level]).c_str()),
                              levels()[level], state, queue)) {
        controller_->restore(std::move(state), queue);
    }
    show(controller_->session(), controller_->queuedVehicle());
    save();
}

void GameScene::save() const {
    if (!controller_) return;
    auto* store = UserDefault::getInstance();
    const auto key = saveKey(controller_->session().level());
    store->setStringForKey(key.c_str(), encodeSave(controller_->session().state(), controller_->queuedVehicle()));
    store->flush();
}

void GameScene::suspend() {
    suspended_ = true;
    controller_->pause();
    save();
}

void GameScene::wake() {
    suspended_ = false;
    fractional_ = 0;
    if (overlay_ != Overlay::Pause) controller_->resume();
}

void GameScene::onExit() {
    save();
    Scene::onExit();
}

void GameScene::update(float delta) {
    if (suspended_) return;
    fractional_ += std::max(0.f, delta) * 1000;
    const auto elapsed = static_cast<Tick>(fractional_);
    fractional_ -= elapsed;
    clock_ += elapsed;
    const auto finished = std::find_if(animations_.begin(), animations_.end(), [&](const Animation& animation) {
        return animation.waiting && clock_ >= animation.start + RefillTime;
    });
    if (finished != animations_.end()) {
        const auto token = finished->event.token;
        controller_->completeBatch(token);
    }
    const auto end = std::remove_if(animations_.begin(), animations_.end(), [&](const Animation& animation) {
        return !animation.waiting && clock_ >= animation.start + RefillTime;
    });
    if (end != animations_.end()) {
        animations_.erase(end, animations_.end());
        dirty_ = true;
    }
    controller_->update(elapsed);
    if (controller_->session().active() && clock_ >= lastSaved_ + 1250) {
        lastSaved_ = clock_;
        save();
    }
}

void GameScene::play(const orchard::Event& event, bool wait) {
    if (event.kind == EventKind::Collected || event.kind == EventKind::Swapped) {
        animations_.push_back({event, clock_, wait});
        if (!event.unlockedCards.empty()) feedback_ = u8"底层果蔬露出来了";
    } else {
        if (event.kind == EventKind::Delivered) feedback_ = u8"满载运出，腾出一个候车位";
        else feedback_ = u8"未满载，点候车车可再次发车";
        save();
    }
    dirty_ = true;
}

void GameScene::settleAnimations() { animations_.clear(); dirty_ = true; }

void GameScene::reportDispatch(int, DispatchResult outcome) {
    blocked_ = outcome.blocker;
    switch (outcome.error) {
    case DispatchError::None: feedback_ = u8"已发车"; save(); break;
    case DispatchError::Blocked: feedback_ = u8"请先移走描边的挡路车辆"; break;
    case DispatchError::NoBay: feedback_ = u8"候车区已满，可以重新发出候车车辆"; break;
    case DispatchError::ExitBusy: feedback_ = u8"已预约，前车出库后发车"; break;
    case DispatchError::Stalled: feedback_ = u8"候车车辆暂无可收果蔬"; break;
    case DispatchError::Busy: feedback_ = u8"请等待当前动作结算"; break;
    }
    dirty_ = true;
}

void GameScene::selectTruck(int vehicle) {
    if (targeting_) {
        const bool swapped = controller_->swap(vehicle);
        if (swapped) targeting_ = false;
        feedback_ = swapped ? u8"同色果蔬已换到临路" : u8"请选还有同色果蔬可翻的车";
        dirty_ = true;
    } else {
        controller_->select(vehicle);
    }
    save();
}

bool GameScene::press(Vec2 point) {
    for (auto item = buttons_.rbegin(); item != buttons_.rend(); ++item) {
        if (!item->area.containsPoint(point)) continue;
        auto callback = item->press;
        callback();
        return true;
    }
    return overlay_ != Overlay::None;
}

void GameScene::sprite(const std::string& key, const std::string& asset, Vec2 pos,
                       Size bounds, int z, float angle, int shade) {
    auto& node = sprites_[key];
    if (!node) {
        node = Sprite::create("assets/" + asset);
        if (!node) return;
        addChild(node, z);
    }
    node->setLocalZOrder(z);
    node->setPosition(pos);
    node->setRotation(angle);
    const auto size = node->getContentSize();
    node->setScale(std::min(bounds.width / size.width, bounds.height / size.height));
    node->setColor(Color3B(shade, shade, shade));
    node->setVisible(true);
}

void GameScene::label(const std::string& key, const std::string& text, Vec2 position,
                      int size, int z, Color3B color) {
    auto& node = labels_[key];
    if (!node) {
        node = Label::createWithSystemFont(text, "sans-serif", size);
        if (!node) return;
        addChild(node, z);
    } else if (node->getString() != text) node->setString(text);
    node->setTextColor(Color4B(color.r, color.g, color.b, 255));
    node->setPosition(position);
    node->setVisible(true);
}

void GameScene::button(const std::string& key, const std::string& text, Rect area,
                       std::function<void()> action, bool enabled) {
    const bool overlay = overlay_ != Overlay::None;
    box(overlay ? modal_ : geometry_, area, enabled ? Field : Color4F(.79f, .79f, .68f, 1));
    label(key, text, center(area), 14, overlay ? 33 : 20);
    if (enabled) buttons_.push_back({area, std::move(action)});
}

void GameScene::show(const GameSession& session, int queuedVehicle) {
    if (overlay_ != Overlay::Pause) {
        Overlay next = Overlay::None;
        if (session.state().result == Result::Won) next = Overlay::Won;
        else if (session.state().result == Result::Lost) next = Overlay::Lost;
        else if (!targeting_ && session.stalled()) next = Overlay::Stalled;
        dirty_ = dirty_ || overlay_ != next;
        overlay_ = next;
    }
    if (!dirty_ && !session.active() && animations_.empty()) return;
    dirty_ = false;
    for (auto& pair : sprites_) if (pair.second) pair.second->setVisible(false);
    for (auto& pair : labels_) if (pair.second) pair.second->setVisible(false);
    geometry_->clear();
    modal_->clear();
    buttons_.clear();
    drawOrchard(session);
    drawTrucks(session, queuedVehicle);
    drawHud(session);
    if (overlay_ != Overlay::None) {
        buttons_.clear();
        drawOverlay(session);
    }
}

void GameScene::drawOrchard(const GameSession& session) {
    const auto& state = session.state();
    const int sectors = static_cast<int>(state.board.size());
    const auto covered = session.coveredCards();
    std::vector<bool> occupied(covered.size());
    for (const auto& column : state.board) for (const auto& fruit : column) {
        if (fruit.card >= 0) occupied[fruit.card] = true;
    }
    for (int card = static_cast<int>(occupied.size()) - 1; card >= 0; --card) {
        if (!occupied[card]) continue;
        const auto tray = trayAt(card);
        const auto n = tray.normal * 32;
        const auto t = tray.tangent * (tray.width / 2);
        const Vec2 corners[] = {screen(tray.point-n-t), screen(tray.point-n+t),
                                screen(tray.point+n+t), screen(tray.point+n-t)};
        const auto color = covered[card] ? Color4F(.68f, .65f, .44f, 1) : Cream;
        geometry_->drawPolygon(corners, 4, color, 1, Green);
    }
    for (int sector = 0; sector < sectors; ++sector) {
        int depth = 0;
        int lastCard = -2;
        for (const auto& fruit : state.board[sector]) {
            if (lastCard != fruit.card) depth = 0;
            lastCard = fruit.card;
            float visibleDepth = depth++;
            int shade = (fruit.card >= 0 && (covered[fruit.card] || state.time < state.cardReadyAt[fruit.card]))
                          ? 166 : 255;
            for (const auto& animation : animations_) {
                const auto move = std::find_if(animation.event.moves.begin(), animation.event.moves.end(),
                    [&](const FruitMove& candidate) { return candidate.fruit.id == fruit.id; });
                const float amount = clamp(float(clock_ - animation.start) / RefillTime);
                if (move != animation.event.moves.end()) {
                    const auto difference = move->from - move->to;
                    visibleDepth += difference * (1 - amount) * (1 - amount);
                }
                if (std::find(animation.event.unlockedCards.begin(), animation.event.unlockedCards.end(),
                              fruit.card) != animation.event.unlockedCards.end()) shade = int(166 + 89 * amount);
            }
            const int size = fruit.card < 0 ? 28 : 19;
            sprite("fruit" + std::to_string(fruit.id), fruitAsset(fruit.color),
                   fruitAt(sector, sectors, fruit.card, visibleDepth), Size(size, size), shade < 200 ? 4 : 5, 0, shade);
        }
    }
    for (const auto& animation : animations_) {
        const auto& event = animation.event;
        if (event.kind != EventKind::Collected || clock_ >= animation.start + FlightTime) continue;
        const auto& truck = state.trucks[event.vehicle];
        const float progress = routeProgress(truck, state.time);
        const float amount = clamp(float(clock_ - animation.start) / FlightTime);
        const auto source = fruitAt(event.sector, sectors, event.fruit.card, 0);
        const auto target = path(progress) - Vec2(0, 5);
        sprite("fruit" + std::to_string(event.fruit.id), fruitAsset(event.fruit.color),
               source.lerp(target, amount) + Vec2(0, 11 * std::sin(amount * Pi)), Size(17, 17), 14);
    }
}

void GameScene::drawTrucks(const GameSession& session, int queuedVehicle) {
    const auto& level = session.level();
    const auto& state = session.state();
    const float cellWidth = Parking.size.width / level.width;
    const float cellHeight = std::min(39.f, Parking.size.height / level.height);
    const float parkingTop = Parking.getMidY() + cellHeight * level.height / 2;
    box(geometry_, Parking, Color4F(.82f, .73f, .53f, 1));
    const float bayWidth = 358.f / state.bays;
    for (int bay = 0; bay < state.bays; ++bay) {
        box(geometry_, Rect(17 + bayWidth * bay, 297, bayWidth - 4, 38), Cream);
    }

    for (int vehicle = 0; vehicle < static_cast<int>(state.trucks.size()); ++vehicle) {
        const auto& truck = state.trucks[vehicle];
        const auto& spec = level.trucks[vehicle];
        const std::string key = level.id + spec.id;
        if (truck.status == TruckStatus::Parked || truck.status == TruckStatus::Exiting) {
            const auto direction = directionOffset(spec.direction);
            const float width = cellWidth * (direction.x ? spec.length() : 1);
            const float height = cellHeight * (direction.y ? spec.length() : 1);
            const bool exiting = truck.status == TruckStatus::Exiting;
            const float shift = exiting ? truck.exitDistance * clamp(float(state.time - truck.start) /
                  (truck.until - truck.start)) : 0;
            const Rect area(16 + (spec.origin.x + direction.x * shift) * cellWidth,
                            parkingTop - (spec.origin.y + direction.y * shift) * cellHeight - height,
                            width, height);
            if (exiting && !Parking.containsPoint(center(area))) continue;
            if (!exiting) {
                const auto shade = blocked_ == vehicle || queuedVehicle == vehicle ? Amber : Cream;
                box(geometry_, Rect(area.origin.x + 1, area.origin.y + 1, width - 2, height - 2), shade);
                buttons_.push_back({area, [this, vehicle] { selectTruck(vehicle); }});
            }
            const Size bounds = direction.x ? Size(height * .70f, width * .85f) : Size(width * .79f, height * .84f);
            sprite("truck"+key, truckAsset(spec), center(area), bounds, 10, static_cast<int>(spec.direction) * 90.f);
            label("capacity"+key, std::to_string(spec.capacity), Vec2(area.getMaxX() - 7, area.getMinY() + 7), 11);
        }
        if (truck.bay >= 0) {
            const Rect bay(17 + truck.bay * bayWidth, 297, bayWidth - 4, 38);
            const bool waiting = truck.status == TruckStatus::Waiting;
            box(geometry_, bay, waiting ? Field : Color4F(.86f, .82f, .64f, 1));
            sprite("bay"+key, truckAsset(spec), center(bay) + Vec2(0, 5), Size(15, 34), 12, 90, waiting ? 255 : 190);
            label("load"+key, std::to_string(truck.load) + "/" + std::to_string(spec.capacity),
                  Vec2(bay.getMidX(), bay.getMinY() + 7), 10);
            if (waiting) buttons_.push_back({bay, [this, vehicle] { selectTruck(vehicle); }});
        }
        if (truck.status == TruckStatus::Running || truck.status == TruckStatus::Arriving) {
            const float progress = routeProgress(truck, state.time);
            Vec2 position = path(progress);
            if (truck.status == TruckStatus::Arriving) position.y -= (state.time - truck.start) * .055f;
            const float angle = routeAngle(progress);
            const float size = 29.f + spec.capacity * 2;
            sprite("truck"+key, truckAsset(spec), position, Size(size * .68f, size), 11, angle);
            const Vec2 along(std::sin(angle*Pi/180), std::cos(angle*Pi/180));
            const Vec2 across(along.y, -along.x);
            for (int i = 0; i < truck.load; ++i) {
                const bool inAir = std::any_of(animations_.begin(), animations_.end(), [&](const Animation& animation) {
                    return animation.event.kind == EventKind::Collected && animation.event.vehicle == vehicle &&
                      animation.event.cargoIndex == i && clock_ < animation.start + FlightTime;
                });
                if (inAir) continue;
                sprite("cargo"+key+std::to_string(i),fruitAsset(spec.color),
                       position - along * (3 + (i / 2) * 5) + across * ((i % 2 ? 1 : -1) * 3),
                       Size(7, 7), 12);
            }
        }
    }
}

void GameScene::drawHud(const GameSession& session) {
    const auto& state = session.state();
    const auto name = std::string(session.level().name);
    label("title", u8"果园发车", {62, 733}, 21);
    label("level", name, {196, 733}, 17);
    label("progress", std::to_string(state.delivered) + " / " + std::to_string(state.total), {195, 492}, 23);
    label("progress-title", u8"运出果蔬", {195, 516}, 12);
    label("entry", u8"入口", path(0) + Vec2(25, 17), 10);
    label("exit", u8"出口", path(1) + Vec2(-25, 17), 10);
    const int used = std::count_if(state.trucks.begin(), state.trucks.end(), [](const TruckState& truck) { return truck.bay >= 0; });
    label("bays", u8"候车区  " + std::to_string(used) + " / " + std::to_string(state.bays), {67, 345}, 14);
    label("parking", u8"停车场", {47, 281}, 14);
    label("feedback", feedback_, {195, 68}, 13);
    if (overlay_ != Overlay::None) return;
    button("pause", u8"暂停", Rect(269, 715, 48, 35), [this] {
        overlay_ = Overlay::Pause;
        dirty_ = true;
        controller_->pause();
        save();
    });
    button("level-next", u8"换关", Rect(324, 715, 49, 35), [this] {
        loadLevel((levelIndex_ + 1) % static_cast<int>(levels().size()));
    });
    button("extra-bay", u8"+ 加位", Rect(17, 15, 175, 40), [this] {
        if (controller_->addBay()) { targeting_ = false; save(); dirty_ = true; }
    }, session.canAddBay());
    button("swap", targeting_ ? u8"取消选车" : u8"翻果", Rect(199, 15, 174, 40), [this] {
        targeting_ = !targeting_;
        feedback_ = targeting_ ? u8"选择要翻出同色果蔬的车辆" : u8"点货车发车";
        dirty_ = true;
    }, !session.active() && !state.gate && !state.swapUsed);
}

void GameScene::drawOverlay(const GameSession& session) {
    box(modal_, Rect(0, 0, 390, 760), Color4F(.10f, .18f, .12f, .64f));
    box(modal_, Rect(39, 250, 312, 250), Cream);
    const bool won = overlay_ == Overlay::Won;
    const bool paused = overlay_ == Overlay::Pause;
    const bool stalled = overlay_ == Overlay::Stalled;
    const char* title = won ? u8"全部运出" : paused ? u8"已暂停" : stalled ? u8"候车区卡住了" : u8"运输未完成";
    label("modal-title", title, {195, 461}, 23, 33);
    const auto& state = session.state();
    label("modal-status", won ? u8"已运出 " + std::to_string(state.total) + u8" 颗果蔬" :
          paused ? u8"点货车收同色果蔬，满载腾位" : u8"可以换个发车顺序再试", {195, 429}, 14, 33);
    if (paused) {
        button("continue", u8"继续游戏", Rect(65, 363, 260, 38), [this] {
            overlay_ = Overlay::None;
            dirty_ = true;
            controller_->resume();
        });
    } else if (won) {
        button("next", u8"下一关", Rect(65, 363, 260, 38), [this] {
            loadLevel((levelIndex_ + 1) % static_cast<int>(levels().size()));
        });
    } else if (stalled) {
        button("rescue", u8"加一个车位", Rect(65, 370, 126, 35), [this] {
            if (controller_->addBay()) save();
        }, session.canAddBay());
        bool swap = false;
        for (int i = 0; i < static_cast<int>(state.trucks.size()); ++i) {
            if (state.trucks[i].status == TruckStatus::Waiting && session.canSwap(i)) swap = true;
        }
        button("rescue-swap", u8"翻果救场", Rect(199, 370, 126, 35), [this] {
            targeting_ = true;
            dirty_ = true;
            feedback_ = u8"选一辆候车区车辆";
        }, swap);
        button("give-up", u8"结束本局", Rect(65, 323, 260, 35), [this] {
            if (controller_->markLost()) save();
        });
    }
    button("restart", u8"重新开始", Rect(65, 272, 260, 36), [this] { loadLevel(levelIndex_, true); });
}
