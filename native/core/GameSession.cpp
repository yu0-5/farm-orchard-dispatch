#include "GameSession.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <limits>
#include <set>
#include <stdexcept>
#include <tuple>

namespace orchard {
namespace {
bool underway(const TruckState& truck) {
    return truck.status == TruckStatus::Exiting || truck.status == TruckStatus::Queued ||
           truck.status == TruckStatus::Running || truck.status == TruckStatus::Arriving;
}

int fruitCount(const Board& board) {
    int total = 0;
    for (const auto& column : board) total += static_cast<int>(column.size());
    return total;
}

Tick contactTime(const TruckState& truck, int sectorCount) {
    return truck.start + std::lround(contactFraction(truck.sector, sectorCount) * LapTime);
}
}

double contactFraction(int sector, int count) {
    return .1 + .8 * (sector + .5) / count;
}

GameSession::GameSession(const Level& level, RefillClock refillClock, int generation)
    : level_(level), refillClock_(refillClock), rules_(makeLayoutRules(level_)) {
    validateLevel(level_);
    state_.level = level_.id;
    state_.generation = generation;
    state_.bays = level_.bays;
    state_.board = level_.board;
    state_.total = fruitCount(level_.board);
    state_.trucks.resize(level_.trucks.size());
    state_.readyAt.resize(level_.board.size());
    state_.cardReadyAt.resize(level_.cardBlockers.size());
}

bool GameSession::active() const {
    return std::any_of(state_.trucks.begin(), state_.trucks.end(), underway);
}

bool GameSession::exitBusy() const {
    return std::any_of(state_.trucks.begin(), state_.trucks.end(),
        [](const TruckState& truck) { return truck.status == TruckStatus::Exiting; });
}

int GameSession::freeBay() const {
    for (int bay = 0; bay < state_.bays; ++bay) {
        if (std::none_of(state_.trucks.begin(), state_.trucks.end(),
            [bay](const TruckState& truck) { return truck.bay == bay; })) return bay;
    }
    return -1;
}

DispatchResult GameSession::sweptExit(int vehicle) const {
    std::vector<int> parking(level_.width * level_.height, -1);
    for (int i = 0; i < static_cast<int>(state_.trucks.size()); ++i) {
        if (i == vehicle || state_.trucks[i].status != TruckStatus::Parked) continue;
        for (const auto cell : footprint(level_.trucks[i])) {
            parking[cell.y * level_.width + cell.x] = i;
        }
    }
    for (int distance = 1; ; ++distance) {
        bool anyInside = false;
        for (const auto cell : footprint(level_.trucks[vehicle], distance)) {
            if (!containsCell(level_, cell)) continue;
            anyInside = true;
            const int occupant = parking[cell.y * level_.width + cell.x];
            if (occupant >= 0) return {DispatchError::Blocked, occupant};
        }
        if (!anyInside) return {DispatchError::None, -1, distance};
    }
}

bool GameSession::collectable(int sector) const {
    return sector >= 0 && sector < static_cast<int>(state_.board.size()) &&
           state_.time >= state_.readyAt[sector] &&
           rules_->exposed(state_.board, sector, state_.time, state_.cardReadyAt);
}

bool GameSession::stalled() const {
    if (state_.result != Result::Playing || state_.gate || active()) return false;
    std::array<bool, 6> available{};
    for (int sector = 0; sector < static_cast<int>(state_.board.size()); ++sector) {
        if (collectable(sector)) available[static_cast<int>(state_.board[sector].front().color)] = true;
    }
    const bool bayExists = freeBay() >= 0;
    for (int i = 0; i < static_cast<int>(state_.trucks.size()); ++i) {
        const auto& truck = state_.trucks[i];
        if (truck.status == TruckStatus::Waiting &&
            available[static_cast<int>(level_.trucks[i].color)]) return false;
        if (bayExists && truck.status == TruckStatus::Parked && sweptExit(i)) return false;
    }
    return true;
}

DispatchResult GameSession::inspectDispatch(int vehicle) const {
    if (state_.result != Result::Playing || state_.gate || vehicle < 0 ||
        vehicle >= static_cast<int>(state_.trucks.size())) return {DispatchError::Busy};
    const auto status = state_.trucks[vehicle].status;
    if (status == TruckStatus::Waiting) return {stalled() ? DispatchError::Stalled : DispatchError::None};
    if (status != TruckStatus::Parked) return {DispatchError::Busy};
    const int bay = freeBay();
    if (bay < 0) return {DispatchError::NoBay};
    auto result = sweptExit(vehicle);
    if (!result) return result;
    if (exitBusy()) return {DispatchError::ExitBusy};
    result.bay = bay;
    return result;
}

DispatchResult GameSession::dispatch(int vehicle) {
    const auto admission = inspectDispatch(vehicle);
    if (!admission) return admission;
    auto& truck = state_.trucks[vehicle];
    truck.sequence = ++state_.sequence;
    if (truck.status == TruckStatus::Waiting) {
        truck.status = TruckStatus::Queued;
    } else {
        truck.status = TruckStatus::Exiting;
        truck.start = state_.time;
        truck.until = state_.time + admission.distance * ParkingCellTime;
        truck.exitDistance = admission.distance;
        truck.bay = admission.bay;
    }
    return admission;
}

GameSession::Milestone GameSession::nextMilestone() const {
    Milestone next{std::numeric_limits<Tick>::max(), Step::Enter, -1};
    const auto key = [&](const Milestone& event) {
        const int sequence = event.vehicle < 0 ? 0 : state_.trucks[event.vehicle].sequence;
        return std::make_tuple(event.time, event.kind, sequence);
    };
    const auto consider = [&](Tick time, Step step, int vehicle) {
        const Milestone candidate{time, step, vehicle};
        if (key(candidate) < key(next)) next = candidate;
    };

    int feeder = -1;
    const auto sectors = static_cast<int>(state_.board.size());
    for (int i = 0; i < static_cast<int>(state_.trucks.size()); ++i) {
        const auto& truck = state_.trucks[i];
        switch (truck.status) {
        case TruckStatus::Exiting: consider(truck.until, Step::ExitParking, i); break;
        case TruckStatus::Arriving: consider(truck.until, Step::Arrival, i); break;
        case TruckStatus::Running:
            if (truck.sector < sectors) consider(contactTime(truck, sectors), Step::Contact, i);
            else consider(truck.start + LapTime, Step::EndTrack, i);
            break;
        default: break;
        }
        if ((truck.status == TruckStatus::Queued || truck.status == TruckStatus::Exiting) &&
            (feeder < 0 || truck.sequence < state_.trucks[feeder].sequence)) feeder = i;
    }
    if (feeder >= 0 && state_.trucks[feeder].status == TruckStatus::Queued) {
        consider(std::max(state_.time, state_.lastEntry + Headway), Step::Enter, feeder);
    }
    return next;
}

std::vector<Event> GameSession::advance(Tick elapsed) {
    std::vector<Event> events;
    if (state_.result != Result::Playing || state_.gate || !active()) return events;
    if (elapsed < 0 || elapsed > 60000) throw std::invalid_argument("Invalid elapsed time");
    const Tick end = state_.time + state_.pendingTime + elapsed;
    state_.pendingTime = 0;
    while (active() && state_.result == Result::Playing) {
        const auto next = nextMilestone();
        if (next.time > end) {
            state_.time = end;
            break;
        }
        state_.time = next.time;
        resolve(next, events);
        if (state_.gate) {
            state_.pendingTime = end - state_.time;
            break;
        }
    }
    return events;
}

void GameSession::resolve(Milestone milestone, std::vector<Event>& events) {
    auto& truck = state_.trucks[milestone.vehicle];
    switch (milestone.kind) {
    case Step::ExitParking:
        truck.status = TruckStatus::Queued;
        break;
    case Step::Enter:
        truck.status = TruckStatus::Running;
        truck.start = state_.time;
        truck.sector = 0;
        state_.lastEntry = state_.time;
        break;
    case Step::EndTrack:
        truck.status = TruckStatus::Arriving;
        truck.start = state_.time;
        truck.until = state_.time + ArrivalTime;
        break;
    case Step::Arrival: {
        Event event;
        event.vehicle = milestone.vehicle;
        event.time = state_.time;
        if (truck.load == level_.trucks[milestone.vehicle].capacity) {
            truck.status = TruckStatus::Shipped;
            truck.bay = -1;
            state_.delivered += truck.load;
            event.kind = EventKind::Delivered;
            if (state_.delivered == state_.total) state_.result = Result::Won;
        } else {
            truck.status = TruckStatus::Waiting;
            event.kind = EventKind::Waiting;
        }
        events.push_back(std::move(event));
        break;
    }
    case Step::Contact:
        collect(milestone.vehicle, events);
        break;
    }
}

void GameSession::collect(int vehicle, std::vector<Event>& events) {
    auto& truck = state_.trucks[vehicle];
    const auto& spec = level_.trucks[vehicle];
    const int sector = truck.sector++;
    if (truck.load == spec.capacity || state_.readyAt[sector] > state_.time) return;
    auto plan = rules_->plan(state_.board, sector, spec.color, state_.time, state_.cardReadyAt);
    if (!plan.accepted) return;

    const bool hasRefill = !plan.moves.empty();
    const bool hasUnlock = !plan.unlockedCards.empty();
    const bool freeze = refillClock_ == RefillClock::WaitForView && (hasRefill || hasUnlock);
    Event event;
    event.kind = EventKind::Collected;
    event.token = {state_.generation, state_.batch + 1};
    event.time = state_.time;
    event.vehicle = vehicle;
    event.sector = sector;
    event.cargoIndex = truck.load;
    event.fruit = plan.fruit;
    event.moves = std::move(plan.moves);
    event.unlockedCards = std::move(plan.unlockedCards);
    events.push_back(std::move(event));

    state_.board[sector].swap(plan.remaining);
    ++truck.load;
    ++state_.batch;
    const Tick settleAt = state_.time + (freeze ? 0 : RefillTime);
    state_.readyAt[sector] = hasRefill ? settleAt : state_.time;
    for (const int card : events.back().unlockedCards) state_.cardReadyAt[card] = settleAt;
    if (freeze) state_.gate = state_.batch;
}

bool GameSession::acknowledge(BatchToken token) {
    if (!state_.gate || state_.generation != token.generation || state_.gate != token.sequence) return false;
    state_.gate = 0;
    return true;
}

bool GameSession::canAddBay() const {
    return state_.result == Result::Playing && !state_.bonusUsed && !state_.gate && !active();
}

bool GameSession::addBay() {
    if (!canAddBay()) return false;
    ++state_.bays;
    state_.bonusUsed = true;
    return true;
}

std::vector<FruitMove> GameSession::swapPlan(int vehicle) const {
    if (vehicle < 0 || vehicle >= static_cast<int>(state_.trucks.size()) ||
        state_.gate || active() || state_.swapUsed || state_.result != Result::Playing) return {};
    const auto& truck = state_.trucks[vehicle];
    const auto& spec = level_.trucks[vehicle];
    if (truck.status != TruckStatus::Parked && truck.status != TruckStatus::Waiting) return {};
    int needed = spec.capacity - truck.load;
    std::vector<FruitMove> candidates;
    for (int sector = 0; sector < static_cast<int>(state_.board.size()); ++sector) {
        if (!collectable(sector)) continue;
        const auto& column = state_.board[sector];
        if (column.front().color == spec.color) {
            --needed;
            continue;
        }
        for (int depth = 1; depth < static_cast<int>(column.size()); ++depth) {
            if (column[depth].color != spec.color || column[depth].card != column.front().card) continue;
            candidates.push_back({column[depth], sector, depth, 0});
            break;
        }
    }
    if (needed <= 0) return {};
    std::sort(candidates.begin(), candidates.end(), [](const FruitMove& a, const FruitMove& b) {
        return std::tie(a.from, a.sector) < std::tie(b.from, b.sector);
    });
    if (static_cast<int>(candidates.size()) > needed) candidates.resize(needed);
    return candidates;
}

bool GameSession::canSwap(int vehicle) const {
    return !swapPlan(vehicle).empty();
}

bool GameSession::swap(int vehicle, Event& event) {
    const auto candidates = swapPlan(vehicle);
    if (candidates.empty()) return false;
    event = {};
    event.kind = EventKind::Swapped;
    event.token = {state_.generation, state_.batch + 1};
    event.time = state_.time;
    event.vehicle = vehicle;
    for (const auto& move : candidates) {
        event.moves.push_back(move);
        event.moves.push_back({state_.board[move.sector].front(), move.sector, 0, move.from});
    }
    for (const auto& move : candidates) {
        auto& column = state_.board[move.sector];
        std::swap(column.front(), column[move.from]);
    }
    state_.swapUsed = true;
    state_.gate = ++state_.batch;
    return true;
}

bool GameSession::markLost() {
    if (!stalled()) return false;
    state_.result = Result::Lost;
    return true;
}

bool GameSession::restore(Snapshot snapshot) {
    if (!validSnapshot(snapshot)) return false;
    snapshot.generation = state_.generation;
    state_ = std::move(snapshot);
    return true;
}

bool GameSession::validSnapshot(const Snapshot& saved) const {
    if (saved.level != level_.id || saved.board.size() != level_.board.size() ||
        saved.readyAt.size() != level_.board.size() || saved.cardReadyAt.size() != level_.cardBlockers.size() ||
        saved.trucks.size() != level_.trucks.size() || saved.total != state_.total ||
        saved.time < 0 || saved.time > 1000000000 || saved.lastEntry < -Headway ||
        saved.lastEntry > saved.time || saved.pendingTime < 0 || saved.pendingTime > 60000 ||
        saved.sequence < 0 || saved.batch < 0 || saved.gate < 0 ||
        (saved.gate && saved.gate != saved.batch) || saved.bays != level_.bays + saved.bonusUsed ||
        saved.result < Result::Playing || saved.result > Result::Lost) return false;

    std::set<int> uniqueFruit;
    std::array<int, 6> remaining{};
    std::array<int, 6> expected{};
    for (std::size_t sector = 0; sector < saved.board.size(); ++sector) {
        if (saved.readyAt[sector] < 0 || saved.readyAt[sector] > saved.time + RefillTime) return false;
        const auto& original = level_.board[sector];
        for (const auto& fruit : saved.board[sector]) {
            if (!uniqueFruit.insert(fruit.id).second || std::none_of(original.begin(), original.end(),
                [&](const Fruit& candidate) {
                    return candidate.id == fruit.id && candidate.color == fruit.color && candidate.card == fruit.card;
                })) return false;
            ++remaining[static_cast<int>(fruit.color)];
        }
    }
    for (const auto readyAt : saved.cardReadyAt) {
        if (readyAt < 0 || readyAt > saved.time + RefillTime) return false;
    }

    int delivered = 0;
    int exiting = 0;
    std::set<int> bays;
    std::set<int> sequences;
    const auto sectors = static_cast<int>(saved.board.size());
    for (std::size_t i = 0; i < saved.trucks.size(); ++i) {
        const auto& truck = saved.trucks[i];
        const auto& spec = level_.trucks[i];
        if (truck.status < TruckStatus::Parked || truck.status > TruckStatus::Shipped ||
            truck.load < 0 || truck.load > spec.capacity ||
            truck.start < 0 || truck.start > saved.time || truck.sector < 0 || truck.sector > sectors) return false;
        if (truck.status == TruckStatus::Parked) {
            if (truck.sequence || truck.load || truck.bay != -1) return false;
        } else {
            if (truck.sequence < 1 || truck.sequence > saved.sequence || !sequences.insert(truck.sequence).second) return false;
            if (truck.status == TruckStatus::Shipped) {
                if (truck.bay != -1 || truck.load != spec.capacity) return false;
                delivered += truck.load;
            } else if (truck.bay < 0 || truck.bay >= saved.bays || !bays.insert(truck.bay).second) return false;
        }
        if (truck.status == TruckStatus::Waiting && truck.load == spec.capacity) return false;
        if (truck.status == TruckStatus::Exiting) {
            if (++exiting > 1 || truck.exitDistance < 1 ||
                truck.exitDistance > std::max(level_.width, level_.height) + spec.length() ||
                truck.until != truck.start + truck.exitDistance * ParkingCellTime || truck.until < saved.time) return false;
        }
        if (truck.status == TruckStatus::Arriving &&
            (truck.until != truck.start + ArrivalTime || truck.until < saved.time)) return false;
        if (truck.status == TruckStatus::Running &&
            (truck.sector == sectors ? truck.start + LapTime : contactTime(truck, sectors)) < saved.time) return false;
        remaining[static_cast<int>(spec.color)] += truck.load;
        expected[static_cast<int>(spec.color)] += spec.capacity;
    }
    return delivered == saved.delivered && remaining == expected &&
           (saved.result == Result::Won) == (delivered == saved.total) &&
           (saved.result == Result::Playing || !std::any_of(saved.trucks.begin(), saved.trucks.end(), underway));
}
}
