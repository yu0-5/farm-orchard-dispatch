#pragma once

#include "GameSession.h"

namespace orchard {
class GameView {
public:
    virtual ~GameView() = default;
    virtual void show(const GameSession& session, int queuedVehicle) = 0;
    virtual void play(const Event& event, bool waitsForView) = 0;
    virtual void settleAnimations() = 0;
    virtual void reportDispatch(int vehicle, DispatchResult outcome) = 0;
};

class GameController {
public:
    GameController(const Level& level, GameView& view,
                   RefillClock clock = RefillClock::Continuous, int generation = 1);

    const GameSession& session() const { return session_; }
    int queuedVehicle() const { return queuedVehicle_; }
    bool restore(Snapshot saved, int queuedVehicle);
    void select(int vehicle);
    void update(Tick wallTime);
    void completeBatch(BatchToken token);
    void pause();
    void resume();
    bool addBay();
    bool swap(int vehicle);
    bool markLost();

private:
    void forward(const Event& event);
    void recoverBatch();

    GameSession session_;
    GameView& view_;
    int queuedVehicle_ = -1;
    Tick waitAge_ = 0;
    bool paused_ = false;
};
}
