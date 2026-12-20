#include "GameController.h"
#include "Save.h"

#include <algorithm>
#include <initializer_list>
#include <iostream>
#include <stdexcept>

using namespace orchard;

namespace {
void require(bool condition, const char* message) {
    if (!condition) throw std::runtime_error(message);
}

const Level& levelAt(std::size_t index) { return levels().at(index); }

int findTruck(const GameSession& session, const char* id) {
    const auto& trucks = session.level().trucks;
    const auto found = std::find_if(trucks.begin(), trucks.end(),
        [id](const TruckSpec& truck) { return truck.id == id; });
    require(found != trucks.end(), "Unknown truck in replay");
    return static_cast<int>(found - trucks.begin());
}

void settle(GameSession& session) {
    for (int step = 0; step < 128 && (session.active() || session.state().gate); ++step) {
        if (session.state().gate) {
            require(session.acknowledge({session.state().generation, session.state().gate}), "Gate did not open");
        } else session.advance(500);
    }
    require(!session.active() && !session.state().gate, "Vehicle flow did not settle");
}

void send(GameSession& session, const char* id) {
    const auto outcome = session.dispatch(findTruck(session, id));
    if (!outcome) throw std::runtime_error(session.level().id + ": cannot dispatch " + id);
    settle(session);
}

void replay(std::size_t index, RefillClock clock, int total, std::initializer_list<const char*> route) {
    GameSession session(levelAt(index), clock);
    for (const auto id : route) send(session, id);
    require(session.state().result == Result::Won, "Replay did not win");
    require(session.state().delivered == total, "Wrong delivered count");
}

void replayAll(RefillClock clock) {
    replay(0, clock, 12, {"first-red", "first-yellow", "first-blue"});
    replay(1, clock, 48, {"red1","green1","yellow1","blue1","green1","yellow1","red2",
                          "blue2","yellow2","red2","green2","blue2"});
    replay(2, clock, 78, {"red-2","green-2","yellow-3a","blue-3a","orange-3a","purple-2","red-4",
                          "green-4","purple-4","blue-3b","red-4","green-4","yellow-3b","red-3",
                          "orange-3b","purple-4","orange-3b"});
    replay(3, clock, 60, {"green3","purple1","green1","yellow1","red1","blue1","green2",
                          "orange1","purple1","red2","orange2","purple2","yellow2","blue2","purple2"});
}

void checkParkingAndSeats() {
    GameSession entry(levelAt(0));
    const auto blocked = entry.dispatch(1);
    require(blocked.error == DispatchError::Blocked && blocked.blocker == 0, "Wrong blocker");
    require(entry.state().trucks[1].bay == -1, "Blocked car took a bay");
    require(static_cast<bool>(entry.dispatch(0)), "Clear car failed");
    require(entry.dispatch(1).error == DispatchError::ExitBusy, "Released exit prematurely");
    require(entry.state().trucks[0].bay == 0, "Did not reserve bay");
    entry.advance(132);
    require(static_cast<bool>(entry.dispatch(1)), "Did not release exit when tail passed");
    settle(entry);

    GameSession main(levelAt(3));
    send(main, "red1");
    const int red = findTruck(main, "red1");
    const auto state = main.state().trucks[red];
    require(state.status == TruckStatus::Waiting && state.load == 2, "Partial load lost");
    require(static_cast<bool>(main.dispatch(red)), "Waiting car failed");
    require(main.state().trucks[red].bay == state.bay && main.state().trucks[red].load == state.load,
            "Waiting car did not retain bay and load");
}

void checkRescueAndFailure() {
    GameSession session(levelAt(3));
    for (const auto id : {"purple1","blue1","orange1","purple2","blue2"}) send(session, id);
    require(session.stalled(), "Full bays should stall");
    const auto initial = session.state();
    require(session.dispatch(5).error == DispatchError::NoBay, "Extra parked car admitted");
    require(session.addBay() && !session.addBay(), "Extra bay must be one-use");
    send(session, "green1");
    require(session.state().delivered == 8, "Rescue did not advance game");

    GameSession swapRecovery(levelAt(3));
    require(swapRecovery.restore(initial), "Stall state did not restore");
    Event event;
    require(swapRecovery.swap(0, event) && event.moves.size() == 8, "Swap plan incorrect");
    require(swapRecovery.acknowledge(event.token), "Swap receipt failed");
    send(swapRecovery, "purple1");
    require(swapRecovery.state().delivered == 4, "Swap did not restore matching collection");

    GameSession failure(levelAt(3));
    require(failure.restore(initial), "Failure input did not restore");
    require(failure.markLost() && !failure.markLost(), "Terminal failure is not idempotent");
    require(failure.state().result == Result::Lost && !failure.dispatch(5), "Lost game accepted an input");
}

void checkTimingAndSave() {
    GameSession frozen(levelAt(1), RefillClock::WaitForView, 7);
    require(static_cast<bool>(frozen.dispatch(0)), "Red dispatch failed");
    frozen.advance(132);
    require(static_cast<bool>(frozen.dispatch(2)), "Yellow dispatch failed");
    const auto events = frozen.advance(600);
    require(!events.empty(), "No collection event");
    const auto frozenState = frozen.state();
    require(frozenState.gate && frozenState.pendingTime > 0, "Missing frame budget checkpoint");
    require(frozen.advance(500).empty() && frozen.state().time == frozenState.time, "Track advanced during receipt");
    require(!frozen.acknowledge({8, frozenState.gate}), "Accepted wrong generation");

    auto data = encodeSave(frozenState, 7);
    Snapshot saved;
    int queued = -1;
    require(decodeSave(data, levelAt(1), saved, queued) && queued == 7, "Save serialization failed");
    GameSession restored(levelAt(1), RefillClock::WaitForView, 8);
    require(restored.restore(saved), "Valid in-flight save rejected");
    require(!restored.acknowledge({7, frozenState.gate}), "Old receipt affected new scene");
    require(restored.acknowledge({8, frozenState.gate}), "Current receipt rejected");
    require(!restored.acknowledge({8, frozenState.gate}), "Duplicate receipt accepted");
    require(frozen.acknowledge({7, frozenState.gate}), "Original receipt rejected");
    settle(restored);
    settle(frozen);
    require(encodeSave(restored.state(), -1) == encodeSave(frozen.state(), -1), "Restore repeated or skipped an event");
    require(!decodeSave(data + "tamper", levelAt(1), saved, queued), "Trailing data accepted");

    GameSession continuous(levelAt(1));
    require(static_cast<bool>(continuous.dispatch(0)), "Continuous dispatch failed");
    continuous.advance(132);
    require(static_cast<bool>(continuous.dispatch(2)), "Continuous follower dispatch failed");
    continuous.advance(700);
    const auto startTime = continuous.state().time;
    require(!continuous.state().gate && continuous.state().trucks[0].status == TruckStatus::Running &&
            continuous.state().trucks[2].status == TruckStatus::Running, "Following traffic stalled");
    continuous.advance(100);
    require(continuous.state().time == startTime + 100, "Logical clock stopped during animation");
}

struct FakeView : GameView {
    int settlements = 0;
    void show(const GameSession&, int) override {}
    void play(const Event&, bool) override {}
    void settleAnimations() override { ++settlements; }
    void reportDispatch(int, DispatchResult) override {}
};

void checkController() {
    FakeView view;
    GameController game(levelAt(1), view, RefillClock::WaitForView);
    game.select(0);
    game.select(2);
    require(game.queuedVehicle() == 2, "Fast tap was not queued");
    for (int frame = 0; frame < 60 && !game.session().state().gate; ++frame) game.update(16);
    require(game.queuedVehicle() == -1 && game.session().state().gate, "Queue or gate did not progress");
    game.update(850);
    require(view.settlements == 1 && !game.session().state().gate, "Missing timeout recovery");
    game.pause();
    const auto time = game.session().state().time;
    game.update(40);
    require(game.session().state().time == time, "Paused clock moved");
    game.resume();
    game.update(16);
    require(game.session().state().time > time, "Resume did not advance");
}
}

int main() {
    try {
        replayAll(RefillClock::Continuous);
        replayAll(RefillClock::WaitForView);
        checkParkingAndSeats();
        checkRescueAndFailure();
        checkTimingAndSave();
        checkController();
        std::cout << "Orchard C++ rules: 8 winning replays plus parking, recovery, timing and save checks passed.\n";
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
