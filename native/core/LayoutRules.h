#pragma once

#include "Level.h"
#include <memory>

namespace orchard {
struct FruitMove {
    Fruit fruit;
    int sector;
    int from;
    int to;
};

struct Collection {
    bool accepted = false;
    Fruit fruit{};
    std::vector<Fruit> remaining;
    std::vector<FruitMove> moves;
    std::vector<int> unlockedCards;
};

class LayoutRules {
public:
    virtual ~LayoutRules() = default;
    virtual std::vector<bool> covered(const Board& board) const = 0;
    virtual bool exposed(const Board& board, int sector, Tick now,
                         const std::vector<Tick>& cardReadyAt) const = 0;
    virtual Collection plan(const Board& board, int sector, Color color, Tick now,
                            const std::vector<Tick>& cardReadyAt) const = 0;
};

std::unique_ptr<LayoutRules> makeLayoutRules(const Level& level);
}
