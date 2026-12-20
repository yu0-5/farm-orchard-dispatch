import assert from 'node:assert/strict';
import { levels } from '../../../../src/levels.mjs';
import { GameSession } from '../../../../src/session.mjs';
import { findWin, settle } from '../../../../test/replay.mjs';

const [id, ...manual] = process.argv.slice(2);
const selected = levels.filter(level => !id || level.id === id);
assert.ok(selected.length, '未知关卡 ' + id);
for (const level of selected) {
  const game = new GameSession(level);
  const route = manual.length ? manual : findWin(level);
  assert.ok(route, level.id + ' 搜索预算内未找到路线，请检查配置或手动回放');
  const count = state => state.cars.filter(c => c.slot !== null).length;
  const steps = [];
  let peak = 0, waitingPeak = 0;
  for (const vehicle of route) {
    const before = game.snapshot();
    const admission = game.dispatch(vehicle);
    assert.ok(admission.ok, [level.id, steps.length + 1, vehicle, admission.reason, admission.blocker].join(' '));
    const dispatched = game.snapshot();
    const previous = before.cars.find(c => c.id === vehicle);
    const active = dispatched.cars.find(c => c.id === vehicle);
    assert.equal(count(dispatched), count(before) + Number(previous.status === 'parked'));
    if (previous.status === 'waiting') assert.equal(active.slot, previous.slot);
    assert.ok(count(dispatched) <= dispatched.capacity);
    peak = Math.max(peak, count(dispatched));
    settle(game);
    const after = game.snapshot();
    const car = after.cars.find(c => c.id === vehicle);
    assert.equal(after.board.flat().length + after.cars.reduce((n,c) => n + c.load, 0), after.total);
    assert.equal(after.delivered - before.delivered, car.status === 'shipped' ? car.capacity : 0);
    assert.equal(after.bonusUsed || after.swapUsed, false);
    waitingPeak = Math.max(waitingPeak, count(after));
    steps.push({vehicle, pickup:car.load - previous.load, waiting:count(after), delivered:after.delivered});
  }
  const result = game.snapshot();
  if (!manual.length) {
    assert.equal(result.result, 'won');
    assert.equal(result.delivered, result.total);
  }
  console.log(JSON.stringify({id:level.id, mode:manual.length?'manual':'search', total:result.total,
    delivered:result.delivered, moves:steps.length, peak, waitingPeak, result:result.result,
    stalled:game.isStalled(), steps}));
}
