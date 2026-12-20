#include "LayoutRules.h"

#include <algorithm>

namespace orchard {
namespace {
class RingRules final : public LayoutRules {
public:
    explicit RingRules(const Level& level) : blockers_(level.cardBlockers) {}

    std::vector<bool> covered(const Board& board) const override {
        return covers(occupied(board));
    }

    bool exposed(const Board& board, int sector, Tick now,
                 const std::vector<Tick>& cardReadyAt) const override {
        const auto& column = board[sector];
        if (column.empty()) return false;
        const int card = column.front().card;
        if (card < 0) return true;
        if (now < cardReadyAt[card]) return false;
        return !covered(board)[card];
    }

    Collection plan(const Board& board, int sector, Color color, Tick now,
                    const std::vector<Tick>& cardReadyAt) const override {
        Collection result;
        const auto& column = board[sector];
        if (column.empty() || column.front().color != color ||
            !exposed(board, sector, now, cardReadyAt)) return result;

        result.accepted = true;
        result.fruit = column.front();
        result.remaining.assign(column.begin() + 1, column.end());
        for (int depth = 1; depth < static_cast<int>(column.size()); ++depth) {
            const auto& fruit = column[depth];
            if (fruit.card == result.fruit.card) {
                result.moves.push_back({fruit, sector, depth, depth - 1});
            }
        }
        if (result.fruit.card >= 0) {
            const auto original = occupied(board);
            const auto remaining = occupied(board, result.fruit.id);
            const auto before = covers(original);
            const auto after = covers(remaining);
            for (int card = 0; card < static_cast<int>(before.size()); ++card) {
                if (before[card] && !after[card] && remaining[card]) {
                    result.unlockedCards.push_back(card);
                }
            }
        }
        return result;
    }

private:
    std::vector<bool> occupied(const Board& board, int removed = -1) const {
        std::vector<bool> result(blockers_.size());
        for (const auto& column : board) {
            for (const auto& fruit : column) {
                if (fruit.card >= 0 && fruit.id != removed) result[fruit.card] = true;
            }
        }
        return result;
    }

    std::vector<bool> covers(const std::vector<bool>& occupiedCards) const {
        std::vector<bool> result(blockers_.size());
        for (std::size_t card = 0; card < blockers_.size(); ++card) {
            const auto& blockers = blockers_[card];
            result[card] = std::any_of(blockers.begin(), blockers.end(),
                [&](int blocker) { return occupiedCards[blocker]; });
        }
        return result;
    }

    std::vector<std::vector<int>> blockers_;
};
}

std::unique_ptr<LayoutRules> makeLayoutRules(const Level& level) {
    return std::make_unique<RingRules>(level);
}
}
