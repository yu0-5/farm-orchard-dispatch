export const directions = { up: [0,-1], right: [1,0], down: [0,1], left: [-1,0] };

export function footprint(car, shift = 0) {
  const [dx, dy] = directions[car.dir];
  return Array.from({ length: car.length }, (_, i) => [
    car.x + (dx ? i : 0) + dx * shift,
    car.y + (dy ? i : 0) + dy * shift
  ]);
}
const key = ([x,y]) => x + ',' + y;
const inside = ([x,y], level) => x >= 0 && x < level.width && y >= 0 && y < level.height;

export function planExit(level, cars, target) {
  const blocked = new Map(cars.filter(car => car.status === 'parked' && car.id !== target.id)
    .flatMap(car => footprint(car).map(cell=>[key(cell),car.id])));
  const steps = [];
  const limit = Math.max(level.width, level.height) + target.length;
  for (let n = 1; n <= limit; n++) {
    const cells = footprint(target, n).filter(cell => inside(cell, level));
    const obstacle = cells.find(cell => blocked.has(key(cell)));
    if (obstacle) return { ok: false, reason: 'blocked', obstacle, blocker:blocked.get(key(obstacle)) };
    steps.push(cells);
    if (!cells.length) return { ok: true, distance: n, steps };
  }
  throw new Error('出库路径无法抵达边界');
}

export function validateParking(level) {
  const cells = new Set();
  for (const car of level.trucks) {
    if (!directions[car.dir]) throw new Error('车辆方向无效');
    for (const cell of footprint(car)) {
      if (!inside(cell, level) || cells.has(key(cell))) throw new Error('车身重叠或超出停车场');
      cells.add(key(cell));
    }
  }
}
