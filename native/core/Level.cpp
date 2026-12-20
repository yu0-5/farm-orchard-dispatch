#include "Level.h"

#include <algorithm>
#include <array>
#include <initializer_list>
#include <set>
#include <stdexcept>
#include <utility>

namespace orchard {
namespace {
Color parseColor(char code) {
    const std::string codes = "rgybpo";
    const auto index = codes.find(code);
    if (index == std::string::npos) throw std::invalid_argument("Unknown fruit color");
    return static_cast<Color>(index);
}

TruckSpec truck(const char* id, char color, int capacity, int x, int y, Direction facing) {
    return {id, parseColor(color), capacity, {x, y}, facing};
}

Board rings(std::initializer_list<const char*> rows) {
    Board board(std::string(*rows.begin()).size() * 2);
    int id = 0;
    for (const std::string row : rows) {
        if (row.size() * 2 != board.size()) throw std::invalid_argument("Uneven rings");
        for (std::size_t column = 0; column < board.size(); ++column) {
            board[column].push_back({id++, parseColor(row[column / 2]), -1});
        }
    }
    return board;
}

Board trays(const std::vector<std::string>& front, const std::vector<std::string>& back) {
    Board board(27);
    int id = 0;
    int layer = 0;
    for (const auto* cards : {&front, &back}) {
        for (std::size_t card = 0; card < cards->size(); ++card) {
            for (std::size_t index = 0; index < (*cards)[card].size(); ++index) {
                const char code = (*cards)[card][index];
                if (code == '-') continue;
                board[card * 3 + index % 3].push_back(
                    {id++, parseColor(code), layer * 9 + static_cast<int>(card)});
            }
        }
        ++layer;
    }
    return board;
}

const std::vector<std::vector<int>> stackedBlockers = {
    {}, {}, {}, {}, {}, {}, {}, {}, {},
    {0, 1}, {0, 1}, {2, 3}, {2, 3}, {4}, {5, 6}, {5, 6}, {7, 8}, {7, 8}
};
}

const std::vector<Level>& levels() {
    using D = Direction;
    static const std::vector<Level> data = {
        {"first", u8"第一次发车", 6, 2, 5, Layout::StackedRing,
         trays({"", "", "yy-", "rr-", "rr-", "bbb", "b--"}, {"", "", "", "", "yy-"}),
         {truck("first-red",'r',4,0,0,D::Left),truck("first-yellow",'y',4,2,0,D::Left),
          truck("first-blue",'b',4,4,1,D::Right)}, stackedBlockers},
        {"grove", u8"果园初航", 12, 3, 5, Layout::Ring,
         rings({"rrggyybb", "gbgbyryr", "byrgbyrg"}),
         {truck("red1",'r',4,0,0,D::Left),truck("green1",'g',8,2,0,D::Left),
          truck("yellow1",'y',6,9,0,D::Right),truck("blue1",'b',6,6,0,D::Right),
          truck("red2",'r',8,0,2,D::Left),truck("blue2",'b',6,4,2,D::Left),
          truck("green2",'g',4,7,2,D::Right),truck("yellow2",'y',6,9,2,D::Right)}, {}},
        {"stacked", u8"叠层果园", 9, 5, 5, Layout::StackedRing,
         trays({"rrrggg", "rrrggg", "gggppp", "yyybbb", "yyybbb", "bbbooo", "oooppp", "ppprrr", "ooorrr"},
               {"gggyyy", "", "bbbrrr", "", "yyyrrr", "", "pppooo"}),
         {truck("red-2",'r',4,0,0,D::Left),truck("red-4",'r',8,2,0,D::Left),
          truck("red-3",'r',6,6,0,D::Right),truck("green-2",'g',4,0,1,D::Left),
          truck("green-4",'g',8,2,1,D::Left),truck("yellow-3a",'y',6,0,2,D::Left),
          truck("yellow-3b",'y',6,3,2,D::Left),truck("blue-3a",'b',6,6,1,D::Right),
          truck("blue-3b",'b',6,6,2,D::Right),truck("purple-2",'p',4,0,3,D::Left),
          truck("purple-4",'p',8,2,3,D::Left),truck("orange-3a",'o',6,0,4,D::Left),
          truck("orange-3b",'o',6,3,4,D::Left)}, stackedBlockers},
        {"traffic", u8"车位考验", 12, 5, 5, Layout::Ring,
         rings({"ggggrggygg", "pborgypbor", "ygpborypbo"}),
         {truck("purple1",'p',4,0,0,D::Left),truck("blue1",'b',4,0,1,D::Left),
          truck("orange1",'o',4,0,2,D::Left),truck("purple2",'p',4,0,3,D::Left),
          truck("blue2",'b',4,0,4,D::Left),truck("green1",'g',8,3,0,D::Left),
          truck("green2",'g',6,3,1,D::Up),truck("green3",'g',6,6,2,D::Down),
          truck("red1",'r',4,10,0,D::Right),truck("orange2",'o',4,10,1,D::Right),
          truck("yellow1",'y',4,10,2,D::Right),truck("red2",'r',4,10,3,D::Right),
          truck("yellow2",'y',4,10,4,D::Right)}, {}}
    };
    return data;
}

const char* colorKey(Color color) {
    static const char* const keys[] = {"red", "green", "yellow", "blue", "purple", "orange"};
    return keys[static_cast<int>(color)];
}

Cell directionOffset(Direction direction) {
    static const Cell offsets[] = {{0, -1}, {1, 0}, {0, 1}, {-1, 0}};
    return offsets[static_cast<int>(direction)];
}

std::vector<Cell> footprint(const TruckSpec& truck, int distance) {
    const auto direction = directionOffset(truck.direction);
    std::vector<Cell> cells;
    for (int length = 0; length < truck.length(); ++length) {
        cells.push_back({truck.origin.x + direction.x * distance + (direction.x ? length : 0),
                         truck.origin.y + direction.y * distance + (direction.y ? length : 0)});
    }
    return cells;
}

bool containsCell(const Level& level, Cell cell) {
    return cell.x >= 0 && cell.x < level.width && cell.y >= 0 && cell.y < level.height;
}

void validateLevel(const Level& level) {
    if (level.width < 1 || level.height < 1 || level.bays < 1 || level.board.empty() ||
        level.trucks.empty()) throw std::invalid_argument("Empty level");
    std::array<int, 6> balance{};
    std::set<int> fruitIds;
    for (const auto& column : level.board) {
        for (const auto& fruit : column) {
            if (!fruitIds.insert(fruit.id).second ||
                (level.layout == Layout::StackedRing &&
                 (fruit.card < 0 || fruit.card >= static_cast<int>(level.cardBlockers.size())))) {
                throw std::invalid_argument("Invalid fruit identity or card");
            }
            ++balance[static_cast<int>(fruit.color)];
        }
    }
    for (std::size_t card = 0; card < level.cardBlockers.size(); ++card) {
        for (const int blocker : level.cardBlockers[card]) {
            if (blocker < 0 || blocker >= static_cast<int>(card)) {
                throw std::invalid_argument("Invalid card dependency");
            }
        }
    }
    std::set<std::string> truckIds;
    std::set<std::pair<int,int>> cells;
    for (const auto& truck : level.trucks) {
        if (truck.id.empty() || !truckIds.insert(truck.id).second ||
            (truck.capacity != 4 && truck.capacity != 6 && truck.capacity != 8)) {
            throw std::invalid_argument("Invalid truck configuration");
        }
        for (const auto cell : footprint(truck)) {
            if (!containsCell(level, cell) || !cells.emplace(cell.x, cell.y).second) {
                throw std::invalid_argument("Overlapping or out-of-bounds trucks");
            }
        }
        balance[static_cast<int>(truck.color)] -= truck.capacity;
    }
    if (std::any_of(balance.begin(), balance.end(), [](int count) { return count != 0; })) {
        throw std::invalid_argument("Unbalanced color capacity");
    }
}
}
