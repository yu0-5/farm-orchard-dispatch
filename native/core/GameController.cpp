#include "GameController.h"

#include <algorithm>

namespace orchard {
namespace {
constexpr Tick BatchDeadline = 850;
}

GameController::GameController(const Level& level, GameView& view, RefillClock clock, int generation)
    : session_(level, clock, generation), view_(view) {}

bool GameController::restore(Snapshot saved, int queuedVehicle) {
    if (queuedVehicle < -1 || queuedVehicle >= static_cast<int>(session_.level().trucks.size()) ||
        !session_.restore(std::move(saved))) return false;
    queuedVehicle_ = queuedVehicle;
    recoverBatch();
    view_.show(session_, queuedVehicle_);
    return true;
}

void GameController::select(int vehicle) {
    if (paused_ || queuedVehicle_ >= 0 || vehicle < 0 ||
        vehicle >= static_cast<int>(session_.level().trucks.size())) return;
    const auto outcome = session_.dispatch(vehicle);
    if (outcome.error == DispatchError::ExitBusy ||
        (session_.state().gate &&
         (session_.state().trucks[vehicle].status == TruckStatus::Parked ||
          session_.state().trucks[vehicle].status == TruckStatus::Waiting))) {
        queuedVehicle_ = vehicle;
    }
    view_.reportDispatch(vehicle, outcome);
    view_.show(session_, queuedVehicle_);
}

void GameController::update(Tick wallTime) {
    if (paused_) return;
    if (session_.state().gate) {
        waitAge_ += std::max<Tick>(0, wallTime);
        if (waitAge_ >= BatchDeadline) recoverBatch();
        view_.show(session_, queuedVehicle_);
        return;
    }
    if (queuedVehicle_ >= 0 && !session_.exitBusy()) {
        const int vehicle = queuedVehicle_;
        queuedVehicle_ = -1;
        view_.reportDispatch(vehicle, session_.dispatch(vehicle));
    }
    for (const auto& event : session_.advance(std::max<Tick>(0, std::min<Tick>(50, wallTime)))) {
        forward(event);
    }
    view_.show(session_, queuedVehicle_);
}

void GameController::forward(const Event& event) {
    const bool waits = event.token.sequence && event.token.sequence == session_.state().gate;
    if (waits) waitAge_ = 0;
    view_.play(event, waits);
}

void GameController::completeBatch(BatchToken token) {
    if (session_.acknowledge(token)) {
        waitAge_ = 0;
        view_.settleAnimations();
    }
}

void GameController::recoverBatch() {
    const auto& state = session_.state();
    if (state.gate) completeBatch({state.generation, state.gate});
}

void GameController::pause() {
    paused_ = true;
    recoverBatch();
    view_.settleAnimations();
    view_.show(session_, queuedVehicle_);
}

void GameController::resume() {
    recoverBatch();
    paused_ = false;
}

bool GameController::addBay() {
    if (paused_ || !session_.addBay()) return false;
    view_.show(session_, queuedVehicle_);
    return true;
}

bool GameController::swap(int vehicle) {
    Event event;
    if (paused_ || !session_.swap(vehicle, event)) return false;
    forward(event);
    view_.show(session_, queuedVehicle_);
    return true;
}

bool GameController::markLost() {
    if (!session_.markLost()) return false;
    queuedVehicle_ = -1;
    view_.show(session_, queuedVehicle_);
    return true;
}
}
