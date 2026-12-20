#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace orchard {
using Tick = std::int64_t;

enum class Color { Red, Green, Yellow, Blue, Purple, Orange };
enum class Direction { Up, Right, Down, Left };
enum class Layout { Ring, StackedRing };
enum class RefillClock { Continuous, WaitForView };

struct Cell {
    int x;
    int y;
};

struct Fruit {
    int id;
    Color color;
    int card = -1;
};

struct TruckSpec {
    std::string id;
    Color color;
    int capacity;
    Cell origin;
    Direction direction;

    int length() const { return capacity / 2; }
};

using Board = std::vector<std::vector<Fruit>>;

struct Level {
    std::string id;
    const char* name;
    int width;
    int height;
    int bays;
    Layout layout;
    Board board;
    std::vector<TruckSpec> trucks;
    std::vector<std::vector<int>> cardBlockers;
};

const std::vector<Level>& levels();
const char* colorKey(Color color);
Cell directionOffset(Direction direction);
std::vector<Cell> footprint(const TruckSpec& truck, int distance = 0);
bool containsCell(const Level& level, Cell cell);
void validateLevel(const Level& level);
}
