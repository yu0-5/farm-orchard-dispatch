import test from 'node:test';
import assert from 'node:assert/strict';
import { GameSession, timing, contactFraction } from '../src/session.mjs';
import { orchardCards } from '../src/orchard-layout.mjs';
import { exposedFruit, occupiedCards } from '../src/ring.mjs';
import { fruitCount, levels } from '../src/levels.mjs';
import { planExit } from '../src/parking.mjs';
import { findWin, settle } from './replay.mjs';

const traffic=levels.find(level=>level.id==='traffic');
const grove=levels.find(level=>level.id==='grove');

test('整车出库检查车身扫掠，拒绝后不占位', () => {
  const session=new GameSession(grove), before=session.snapshot();
  assert.equal(planExit(grove,before.cars,before.cars.find(c=>c.id==='green1')).blocker,'red1');
  assert.equal(session.dispatch('green1').reason,'blocked');
  assert.deepEqual(session.snapshot(),before);
  assert.equal(session.dispatch('red1').ok,true);
  assert.equal(session.dispatch('green1').reason,'exitBusy');
  session.advance(133);
  assert.equal(session.dispatch('green1').ok,true);
});

test('收果和补位期间前后车保持同一逻辑速度，读档只续算未处理接触', () => {
  const session=new GameSession(grove,null,11);
  session.dispatch('red1');
  session.advance(133);
  session.dispatch('yellow1');
  const collected=session.advance(700).find(event=>event.type==='batch');
  assert.equal(collected.batch.vehicle,'red1');
  const snapshot=session.snapshot();
  assert.equal(snapshot.gate,null);
  assert.equal(snapshot.board[0][0].id,'fruit-0-1');
  assert.ok(snapshot.cars.find(car=>car.id==='red1').load>0);
  assert.equal(snapshot.cars.filter(car=>car.status==='running').length,2);

  const reloaded=new GameSession(grove,snapshot,12);
  assert.equal(reloaded.acknowledge(collected.batch),false);
  for (const model of [session,reloaded]) {
    model.advance(110);
    const now=model.snapshot();
    assert.equal(now.time-snapshot.time,110);
    for (const id of ['red1','yellow1']) {
      const before=snapshot.cars.find(car=>car.id===id);
      const after=now.cars.find(car=>car.id===id);
      assert.equal((now.time-after.start)-(snapshot.time-before.start),110);
    }
    settle(model);
  }
  assert.deepEqual({...reloaded.snapshot(),epoch:11},session.snapshot());
});

test('扇区补位按逻辑到期时刻可收集，提前经过只跳过本次接触', () => {
  const level=grove;
  const state=new GameSession(level).snapshot();
  const car=state.cars[0];
  const contact=90;
  Object.assign(car,{ status:'running',slot:0,seq:1,sector:0,
    start:contact-Math.round(contactFraction(0,state.board.length)*timing.lap) });
  state.seq=1;
  for (const readyAt of [contact,contact+1]) {
    state.readyAt[0]=readyAt;
    const session=new GameSession(level,state);
    session.advance(contact+25);
    const current=session.snapshot();
    assert.equal(current.cars[0].sector,1);
    assert.equal(current.cars[0].load,Number(readyAt===contact));
    assert.equal(current.time,contact+25);
  }
});

test('旧版收果中存档升级后保留货量、不再等动画回执', () => {
  const session=new GameSession(grove);
  session.dispatch('red1');
  const batch=session.advance(600).find(event=>event.type==='batch').batch;
  const previous=session.snapshot();
  previous.v=2;
  previous.gate=batch;
  delete previous.readyAt;
  const upgraded=new GameSession(grove,previous,8);
  assert.equal(upgraded.snapshot().gate,null);
  assert.equal(upgraded.snapshot().cars[0].load,previous.cars[0].load);
  upgraded.advance(80);
  assert.equal(upgraded.snapshot().time,previous.time+80);
});

test('满位不能首发，救场只可用一次；也可以提交失败终态', () => {
  const session=new GameSession(traffic);
  for (const id of ['purple1','blue1','orange1','purple2','blue2']) {
    assert.ok(session.dispatch(id).ok);
    settle(session);
  }
  const state=session.snapshot();
  assert.equal(state.cars.filter(c=>c.status==='waiting').length,5);
  assert.equal(session.dispatch('green1').reason,'full');
  assert.equal(session.isStalled(),true);
  const lost=new GameSession(traffic,state);
  assert.equal(lost.giveUp(),true);
  assert.equal(lost.dispatch('green1').ok,false);
  assert.equal(lost.snapshot().result,'lost');
  assert.deepEqual(session.useTool('reserve'),{type:'reserve'});
  assert.equal(session.useTool('reserve'),null);
  assert.ok(session.dispatch('green1').ok);
  settle(session);
  assert.equal(session.snapshot().delivered,8);
  assert.equal(session.snapshot().cars.filter(c=>c.slot!==null).length,5);
});

test('候车车复驶使用同一车位和装载量', () => {
  const session=new GameSession(traffic);
  assert.ok(session.dispatch('red1').ok);
  settle(session);
  const waiting=session.snapshot().cars.find(c=>c.id==='red1');
  assert.equal(waiting.status,'waiting');
  assert.equal(waiting.load,2);
  assert.ok(session.dispatch('red1').ok);
  const queued=session.snapshot().cars.find(c=>c.id==='red1');
  assert.equal(queued.status,'queued');
  assert.equal(queued.slot,waiting.slot);
  assert.equal(queued.load,waiting.load);
});

test('三种车型的占格和装载量明确区分，所有关卡都有多层果蔬', () => {
  for (const level of levels.filter(item=>!item.tutorial)) {
    assert.equal(level.rings.length,level.stacked ? 4 : 3);
    assert.ok(level.rings[0].length>=16);
    assert.deepEqual([...new Set(level.trucks.map(car=>car.length))].sort(),[2,3,4]);
    assert.deepEqual([...new Set(level.trucks.map(car=>car.capacity))].sort(),[4,6,8]);
  }
});

test('叠层关只在所有上层卡清空并露出后收下层果',()=>{
  const level=levels.find(item=>item.id==='stacked');
  const session=new GameSession(level);
  const start=session.snapshot();
  assert.equal(start.total,78);
  assert.ok(start.board.flat().filter(fruit=>fruit.card>=9).every(fruit=>!exposedFruit(start)(fruit)));
  const path=findWin(level,start);
  assert.ok(path);
  let sawPartial=false,sawDelay=false,sawBottom=false;
  for (const id of path) {
    assert.ok(session.dispatch(id).ok);
    while (session.isActive()) {
      const events=session.advance(25);
      const state=session.snapshot(),occupied=occupiedCards(state.board);
      for (const fruit of state.board.flat().filter(item=>item.card>=9)) {
        const blockers=orchardCards[fruit.card].blockers;
        const remaining=blockers.filter(blocker=>occupied.has(blocker)).length;
        if (remaining>0 && remaining<blockers.length) {
          sawPartial=true;
          assert.equal(exposedFruit(state)(fruit),false);
        }
        if (state.cardReadyAt[fruit.card]>state.time) {
          sawDelay=true;
          assert.equal(exposedFruit(state)(fruit),false);
        }
      }
      for (const event of events.filter(item=>item.type==='batch' && item.batch.fruit.card>=9)) {
        sawBottom=true;
        assert.ok(orchardCards[event.batch.fruit.card].blockers.every(card=>!occupied.has(card)));
        assert.ok(event.batch.time>=state.cardReadyAt[event.batch.fruit.card]);
      }
    }
  }
  assert.ok(sawPartial && sawDelay && sawBottom);
  assert.equal(session.snapshot().delivered,78);
});

test('翻出同色果可解满位危机，保持果蔬 ID、总量和车型容量', () => {
  const session=new GameSession(traffic,null,11);
  for (const id of ['purple1','blue1','orange1','purple2','blue2']) {
    assert.ok(session.dispatch(id).ok);
    settle(session);
  }
  const before=session.snapshot();
  const changed=session.useTool('uncover','purple1');
  assert.equal(changed.type,'batch');
  assert.equal(changed.batch.swaps.length,4);
  assert.deepEqual(session.snapshot().board.flat().map(fruit=>fruit.id).sort(),before.board.flat().map(fruit=>fruit.id).sort());
  const restored=new GameSession(traffic,session.snapshot(),12);
  assert.equal(restored.acknowledge(changed.batch),false);
  assert.equal(restored.acknowledge(restored.snapshot().gate),true);
  assert.equal(restored.useTool('uncover','purple1'),null);
  assert.ok(restored.dispatch('purple1').ok);
  settle(restored);
  assert.equal(restored.snapshot().delivered,4);
  assert.equal(restored.snapshot().cars.filter(c=>c.slot!==null).length,4);
});

test('同轨间距与发车顺序保持一致', () => {
  const session=new GameSession(grove);
  assert.ok(session.dispatch('red1').ok);
  session.advance(133);
  assert.ok(session.dispatch('yellow1').ok);
  while (!session.snapshot().cars.find(c=>c.id==='yellow1').start) {
    const state=session.snapshot();
    if (state.gate) session.acknowledge(state.gate); else session.advance(20);
  }
  const [red,yellow]=session.snapshot().cars.filter(c=>['red1','yellow1'].includes(c.id));
  assert.ok(yellow.start-red.start>=timing.headway);
});

test('叠层果园前三次指定发车可揭底卡，并保留可通关路线', () => {
  const level=levels.find(item=>item.id==='stacked');
  const session=new GameSession(level);
  for (const id of ['red-2','yellow-3a','blue-3a']) {
    assert.ok(session.dispatch(id).ok);
    settle(session);
  }
  const state=session.snapshot();
  assert.ok(state.cardReadyAt[13]>0);
  const route=findWin(level,state);
  assert.ok(route);
  assert.ok(route.length+3<=17);
});

for (const level of levels) {
  test(level.name + '可无道具通关', () => {
    const solution=findWin(level);
    assert.ok(solution);
    const s=new GameSession(level);
    for (const id of solution) {
      assert.ok(s.dispatch(id).ok);
      settle(s);
    }
    assert.equal(s.snapshot().result,'won');
    assert.equal(s.snapshot().delivered,fruitCount(level));
    console.log(level.id + '：' + solution.join(' → '));
  });
}
