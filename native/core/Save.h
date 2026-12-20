#pragma once

#include "GameSession.h"

namespace orchard {
std::string encodeSave(const Snapshot& state, int queuedVehicle);
bool decodeSave(const std::string& data, const Level& level, Snapshot& state, int& queuedVehicle);
}
