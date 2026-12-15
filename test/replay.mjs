import { GameSession } from '../src/session.mjs';
import { exposedFruit } from '../src/ring.mjs';

export function settle(session) {
  for (let i=0; i<180 && session.isActive(); i++) {
    const gate=session.snapshot().gate;
    if (gate) session.acknowledge(gate);
    else session.advance(500);
  }
  if (session.isActive()) throw new Error('模拟次数上限');
}

// Only a QA tool. Use state pruning to verify one legal path per level.
export function findWin(level, start = new GameSession(level).snapshot()) {
  const seen=new Set();
  function visit(save, path) {
    if (save.result==='won') return path;
    if (path.length>70 || seen.size>15000) return null;
    const key = JSON.stringify([
      save.board.map(column=>column.map(fruit=>[fruit.color,fruit.card])),
      save.cars.map(car=>[car.status,car.load])
    ]);
    if (seen.has(key)) return null;
    seen.add(key);
    const available=exposedFruit(save);
    const candidates=save.board.map(column=>column[0]).filter(available);
    const scores = new Map(save.cars.map(car=>[
      car.id,(car.status==='waiting'?5:0)+candidates.filter(fruit=>fruit.color===car.color).length*10
    ]));
    const choices=save.cars.filter(car=>['waiting','parked'].includes(car.status))
      .sort((a,b)=>scores.get(b.id)-scores.get(a.id));
    for (const car of choices) {
      const session=new GameSession(level,save);
      if (!session.dispatch(car.id).ok) continue;
      settle(session);
      const solution=visit(session.snapshot(),[...path,car.id]);
      if (solution) return solution;
    }
    return null;
  }
  return visit(start,[]);
}
