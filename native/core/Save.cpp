#include "Save.h"

#include <algorithm>
#include <locale>
#include <sstream>

namespace orchard {
std::string encodeSave(const Snapshot& state, int queuedVehicle) {
    std::ostringstream out;
    out.imbue(std::locale::classic());
    out << "orchard-cpp-1 " << state.level << ' ' << queuedVehicle << '\n'
        << state.time << ' ' << state.lastEntry << ' ' << state.pendingTime << ' '
        << state.sequence << ' ' << state.batch << ' ' << state.gate << ' '
        << state.bays << ' ' << state.delivered << ' ' << state.total << ' '
        << state.bonusUsed << ' ' << state.swapUsed << ' ' << static_cast<int>(state.result) << '\n';
    for (const auto& truck : state.trucks) {
        out << static_cast<int>(truck.status) << ' ' << truck.bay << ' ' << truck.load << ' '
            << truck.sequence << ' ' << truck.sector << ' ' << truck.exitDistance << ' '
            << truck.start << ' ' << truck.until << '\n';
    }
    for (std::size_t sector = 0; sector < state.board.size(); ++sector) {
        out << state.readyAt[sector] << ' ' << state.board[sector].size();
        for (const auto& fruit : state.board[sector]) out << ' ' << fruit.id;
        out << '\n';
    }
    for (const auto readyAt : state.cardReadyAt) out << readyAt << ' ';
    return out.str();
}

bool decodeSave(const std::string& data, const Level& level, Snapshot& state, int& queuedVehicle) {
    if (data.empty() || data.size() > 65536) return false;
    std::istringstream in(data);
    in.imbue(std::locale::classic());
    Snapshot candidate;
    std::string magic;
    int queued = -1;
    int result = -1;
    if (!(in >> magic >> candidate.level >> queued) || magic != "orchard-cpp-1" ||
        candidate.level != level.id || queued < -1 || queued >= static_cast<int>(level.trucks.size())) return false;
    if (!(in >> candidate.time >> candidate.lastEntry >> candidate.pendingTime >>
          candidate.sequence >> candidate.batch >> candidate.gate >> candidate.bays >>
          candidate.delivered >> candidate.total >> candidate.bonusUsed >> candidate.swapUsed >> result) ||
        result < 0 || result > static_cast<int>(Result::Lost)) return false;
    candidate.result = static_cast<Result>(result);
    candidate.trucks.resize(level.trucks.size());
    for (auto& truck : candidate.trucks) {
        int status = -1;
        if (!(in >> status >> truck.bay >> truck.load >> truck.sequence >> truck.sector >>
              truck.exitDistance >> truck.start >> truck.until) ||
            status < 0 || status > static_cast<int>(TruckStatus::Shipped)) return false;
        truck.status = static_cast<TruckStatus>(status);
    }
    candidate.board.resize(level.board.size());
    candidate.readyAt.resize(level.board.size());
    for (std::size_t sector = 0; sector < level.board.size(); ++sector) {
        std::size_t count = 0;
        if (!(in >> candidate.readyAt[sector] >> count) || count > level.board[sector].size()) return false;
        const auto& original = level.board[sector];
        for (std::size_t index = 0; index < count; ++index) {
            int id = -1;
            if (!(in >> id)) return false;
            const auto found = std::find_if(original.begin(), original.end(),
                [id](const Fruit& fruit) { return fruit.id == id; });
            if (found == original.end()) return false;
            candidate.board[sector].push_back(*found);
        }
    }
    candidate.cardReadyAt.resize(level.cardBlockers.size());
    for (auto& time : candidate.cardReadyAt) if (!(in >> time)) return false;
    in >> std::ws;
    if (!in.eof()) return false;
    state = std::move(candidate);
    queuedVehicle = queued;
    return true;
}
}
