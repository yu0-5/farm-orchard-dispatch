#pragma once

#include "LayoutRules.h"

namespace orchard {
constexpr Tick LapTime = 2450;
constexpr Tick Headway = 525;
constexpr Tick ParkingCellTime = 66;
constexpr Tick ArrivalTime = 230;
constexpr Tick RefillTime = 216;
constexpr Tick FlightTime = 108;

double contactFraction(int sector, int count);

enum class TruckStatus { Parked, Exiting, Queued, Running, Arriving, Waiting, Shipped };
enum class Result { Playing, Won, Lost };
enum class DispatchError { None, Busy, NoBay, Blocked, ExitBusy, Stalled };

struct TruckState {
    TruckStatus status = TruckStatus::Parked;
    int bay = -1;
    int load = 0;
    int sequence = 0;
    int sector = 0;
    int exitDistance = 0;
    Tick start = 0;
    Tick until = 0;
};

struct DispatchResult {
    DispatchError error = DispatchError::None;
    int blocker = -1;
    int distance = 0;
    int bay = -1;
    explicit operator bool() const { return error == DispatchError::None; }
};

struct BatchToken {
    int generation = 0;
    int sequence = 0;
};

enum class EventKind { Collected, Delivered, Waiting, Swapped };

struct Event {
    EventKind kind = EventKind::Collected;
    BatchToken token{};
    Tick time = 0;
    int vehicle = -1;
    int sector = -1;
    int cargoIndex = -1;
    Fruit fruit{};
    std::vector<FruitMove> moves;
    std::vector<int> unlockedCards;
};

struct Snapshot {
    std::string level;
    int generation = 1;
    Tick time = 0;
    Tick lastEntry = -Headway;
    Tick pendingTime = 0;
    int sequence = 0;
    int batch = 0;
    int gate = 0;
    int bays = 0;
    int delivered = 0;
    int total = 0;
    bool bonusUsed = false;
    bool swapUsed = false;
    Result result = Result::Playing;
    Board board;
    std::vector<TruckState> trucks;
    std::vector<Tick> readyAt;
    std::vector<Tick> cardReadyAt;
};

class GameSession {
public:
    explicit GameSession(const Level& level, RefillClock refillClock = RefillClock::Continuous,
                         int generation = 1);

    const Level& level() const { return level_; }
    const Snapshot& state() const { return state_; }
    bool active() const;
    bool exitBusy() const;
    bool stalled() const;
    bool collectable(int sector) const;
    std::vector<bool> coveredCards() const { return rules_->covered(state_.board); }
    DispatchResult inspectDispatch(int vehicle) const;
    DispatchResult dispatch(int vehicle);
    std::vector<Event> advance(Tick elapsed);
    bool acknowledge(BatchToken token);
    bool addBay();
    bool canAddBay() const;
    bool canSwap(int vehicle) const;
    bool swap(int vehicle, Event& event);
    bool markLost();
    bool restore(Snapshot snapshot);

private:
    enum class Step { ExitParking, Contact, EndTrack, Arrival, Enter };
    struct Milestone {
        Tick time;
        Step kind;
        int vehicle;
    };

    int freeBay() const;
    DispatchResult sweptExit(int vehicle) const;
    Milestone nextMilestone() const;
    void resolve(Milestone milestone, std::vector<Event>& events);
    void collect(int vehicle, std::vector<Event>& events);
    std::vector<FruitMove> swapPlan(int vehicle) const;
    bool validSnapshot(const Snapshot& snapshot) const;

    Level level_;
    RefillClock refillClock_;
    std::unique_ptr<LayoutRules> rules_;
    Snapshot state_;
};
}
