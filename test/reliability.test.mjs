import test from 'node:test';
import assert from 'node:assert/strict';
import { ProgressStore, SAVE_KEY } from '../src/progress.mjs';
import { GameSession, timing } from '../src/session.mjs';
import { levels } from '../src/levels.mjs';

const traffic=levels.find(level=>level.id==='traffic');
const ids=['purple1','blue1','orange1','purple2','blue2'];
const storage = () => {
  const data=new Map();
  return {
    getItem:key=>data.get(key)??null,
    setItem:(key,value)=>data.set(key,value)
  };
};

test('写入被拒绝或静默丢弃时保留内存快照与预约，重试后可跨关恢复',()=>{
  const disk=storage();
  const store=new ProgressStore(()=>disk);
  const write=disk.setItem;
  const queue=['blue1'];
  disk.setItem=()=>{ throw new Error('quota'); };
  assert.equal(store.save('traffic',{time:120},queue),false);
  queue.shift();
  disk.setItem=()=>{};
  assert.equal(store.save('grove',{time:80},[]),false);
  disk.setItem=write;
  assert.equal(store.save('grove',{time:240},[]),true);
  const restored=new ProgressStore(()=>disk);
  assert.deepEqual(restored.profile.saves.traffic,{state:{time:120},queue:['blue1']});
  assert.equal(restored.profile.saves.grove.state.time,240);
});

test('读取权限恢复时合并其他关卡，主档损坏回退上次有效快照',()=>{
  const disk=storage();
  new ProgressStore(()=>disk).save('grove',{time:60},[]);
  let blocked=true;
  const store=new ProgressStore(()=>{ if (blocked) throw new Error('denied'); return disk; });
  assert.equal(store.save('traffic',{time:1},[]),false);
  blocked=false;
  assert.equal(store.save('traffic',{time:2},[]),true);
  assert.equal(store.save('traffic',{time:3},[]),true);
  disk.setItem(SAVE_KEY,'{');
  const recovered=new ProgressStore(()=>disk);
  assert.equal(recovered.recovered,true);
  assert.equal(recovered.profile.saves.grove.state.time,60);
  assert.equal(recovered.profile.saves.traffic.state.time,2);
});

function convoy() {
  const game=new GameSession(traffic);
  for (const [index,id] of ids.entries()) {
    assert.equal(game.dispatch(id).ok,true);
    const before=game.snapshot();
    for (let i=0;i<25;i++) assert.equal(game.dispatch(id).ok,false);
    if (index<ids.length-1) assert.equal(game.dispatch(ids[index+1]).reason,'exitBusy');
    assert.deepEqual(game.snapshot(),before);
    game.advance(timing.parkingCell*2);
  }
  return game;
}

function firstBoard(truck) {
  const s=new GameSession(levels[0]);
  if (truck) {
    assert.ok(s.dispatch(truck).ok);
    s.advance(5000);
  }
  return s.snapshot();
}

test('旧标签切后台保留另一关的新快照和最近活跃关卡',()=>{
  const disk=storage();
  const older=new ProgressStore(()=>disk);
  older.save('first',firstBoard(),[]);
  const other=new ProgressStore(()=>disk);
  const fleet=convoy().snapshot();
  other.save('traffic',fleet,['green1']);
  assert.ok(older.save('first',firstBoard(),[],{passive:true}));
  const read=new ProgressStore(()=>disk).profile;
  assert.equal(read.level,'traffic');
  assert.deepEqual(read.saves.traffic,{state:fleet,queue:['green1']});
});

test('初次拒读未操作，恢复时优先进入原关，空局不写回',()=>{
  const disk=storage();
  const saved=new ProgressStore(()=>disk);
  saved.save('first',firstBoard('first-red'),[]);
  saved.save('traffic',convoy().snapshot(),[]);
  let denied=true;
  const retry=new ProgressStore(()=>{ if (denied) throw Error('denied'); return disk; });
  assert.equal(retry.save('first',firstBoard(),[]),false);
  denied=false;
  assert.equal(retry.save('first',firstBoard(),[]),true);
  assert.equal(retry.restoreId,'traffic');
  assert.equal(retry.profile.saves.first.state.delivered,4);
  assert.equal(retry.profile.saves.traffic.state.seq,5);
});

for (const choose of ['remote','local']) {
  test('同关两份进度可跨刷新选择并保留副本 '+choose,()=>{
    const disk=storage();
    const original=new ProgressStore(()=>disk);
    original.save('first',firstBoard(),[]);
    const second=new ProgressStore(()=>disk);
    const remote=firstBoard('first-red'), local=firstBoard('first-blue');
    original.save('first',remote,[]);
    assert.equal(second.save('first',local,[]),false);
    assert.equal(second.conflict.id,'first');
    const reload=new ProgressStore(()=>disk);
    assert.deepEqual(reload.profile.saves.first.state,remote);
    assert.ok(reload.resolve(choose));
    const read=new ProgressStore(()=>disk);
    assert.equal(read.conflict,null);
    assert.deepEqual(read.profile.saves.first.state,choose==='local'?local:remote);
    assert.deepEqual(read.profile.alternates.first.state,choose==='local'?remote:local);
    assert.equal(second.resolve('local'),true);
    assert.deepEqual(second.profile.saves.first,read.profile.saves.first);
  });
}

test('旧页未操作时接受同关更新，明确重开允许归零',()=>{
  const disk=storage();
  const tab=new ProgressStore(()=>disk);
  tab.save('first',firstBoard(),[]);
  new ProgressStore(()=>disk).save('first',firstBoard('first-red'),[]);
  assert.ok(tab.save('first',{...firstBoard(),epoch:9},[]));
  assert.equal(tab.restoreId,'first');
  assert.equal(tab.profile.saves.first.state.delivered,4);
  assert.ok(tab.save('first',firstBoard(),[]));
  assert.equal(tab.profile.saves.first.state.delivered,0);
});

test('离线游玩两关均遇冲突时，刷新后依次选择互不覆盖',()=>{
  const disk=storage();
  const original=new ProgressStore(()=>disk);
  original.save('first',firstBoard('first-red'),[]);
  original.save('traffic',convoy().snapshot(),[]);
  let denied=true;
  const tab=new ProgressStore(()=>{ if (denied) throw Error('denied'); return disk; });
  const other=new GameSession(traffic);
  other.dispatch('green3');
  const second=other.snapshot();
  assert.equal(tab.save('first',firstBoard('first-blue'),[]),false);
  assert.equal(tab.save('traffic',second,[]),false);
  denied=false;
  assert.equal(tab.save('traffic',second,[]),false);
  const restore=new ProgressStore(()=>disk);
  assert.equal(restore.conflict.id,'first');
  assert.equal(restore.resolve('remote'),false);
  assert.equal(restore.conflict.id,'traffic');
  assert.ok(restore.resolve('local'));
  assert.deepEqual(restore.profile.saves.first.state,firstBoard('first-red'));
  assert.deepEqual(restore.profile.saves.traffic.state,second);
  assert.equal(restore.profile.alternates.traffic.state.seq,5);
});

test('无效冲突提示不阻塞正常读档',()=>{
  const disk=storage();
  const state=firstBoard('first-blue');
  disk.setItem(SAVE_KEY,JSON.stringify({level:'first',saves:{first:{state,queue:[]}},conflict:{id:'first'}}));
  const restore=new ProgressStore(()=>disk);
  assert.equal(restore.conflict,null);
  assert.equal(restore.profile.saves.first.state.delivered,4);
});

test('教学关开局不能翻果，满位时只允许确有货源的候车车辆',()=>{
  const first=new GameSession(levels[0]);
  assert.deepEqual(first.uncoverTargets(),[]);
  assert.equal(first.useTool('uncover','first-red'),null);
  assert.ok(first.dispatch('first-red').ok);
  const s=convoy();
  assert.deepEqual(s.uncoverTargets(),[]);
  s.advance(6000);
  const targets=s.uncoverTargets();
  assert.ok(targets.includes('purple1'));
  assert.ok(targets.every(id=>ids.includes(id)));
  assert.equal(s.useTool('uncover','red1'),null);
  assert.ok(s.useTool('uncover','purple1'));
  assert.deepEqual(s.uncoverTargets(),[]);
});

test('连续出库与重复输入不超占，五车同轨读档后与连续推进一致',()=>{
  const game=convoy();
  game.advance(1600);
  const saved=game.snapshot();
  const running=saved.cars.filter(car=>car.status==='running').sort((a,b)=>a.seq-b.seq);
  assert.equal(running.length,5);
  assert.equal(new Set(running.map(car=>car.slot)).size,5);
  for (let i=1;i<5;i++) assert.equal(running[i].start-running[i-1].start,timing.headway);
  const restored=new GameSession(traffic,JSON.parse(JSON.stringify(saved)),8);
  assert.equal(restored.dispatch('green1').reason,'full');
  assert.equal(restored.isStalled(),false);
  for (let i=0;i<200;i++) restored.advance(20);
  game.advance(4000);
  assert.deepEqual(restored.snapshot(),{...game.snapshot(),epoch:8});
  assert.equal(game.isStalled(),true);
});

test('最后一批有货未离场不能判胜，满载驶离只交付一次',()=>{
  const game=new GameSession(levels[0]);
  for (const id of ['first-red','first-yellow','first-blue']) {
    assert.ok(game.dispatch(id).ok);
    const distance=game.snapshot().cars.find(car=>car.id===id).distance;
    game.advance(distance*timing.parkingCell + timing.lap + timing.arrival-1);
    const state=game.snapshot();
    assert.equal(state.result,'playing');
    assert.equal(game.giveUp(),false);
    if (id==='first-blue') {
      assert.equal(state.board.flat().length,0);
      assert.equal(state.delivered,8);
      const resumed=new GameSession(levels[0],state);
      resumed.advance(1);
      assert.equal(resumed.snapshot().delivered,12);
      assert.equal(resumed.snapshot().result,'won');
      assert.deepEqual(resumed.advance(9999),[]);
      assert.equal(resumed.dispatch(id).ok,false);
    }
    game.advance(10000);
  }
});

test('满位翻果解除停滞，重复回执与旧代次无效，复驶腾位后可发新车',()=>{
  const game=convoy();
  game.advance(6000);
  const {batch}=game.useTool('uncover','purple1');
  assert.equal(game.isStalled(),false);
  const restored=new GameSession(traffic,game.snapshot(),2);
  assert.equal(restored.acknowledge(batch),false);
  const receipt=restored.snapshot().gate;
  assert.equal(restored.acknowledge(receipt),true);
  assert.equal(restored.acknowledge(receipt),false);
  assert.ok(restored.dispatch('purple1').ok);
  assert.equal(restored.snapshot().cars.filter(c=>c.slot!==null).length,5);
  restored.advance(4000);
  assert.equal(restored.snapshot().delivered,4);
  assert.ok(restored.dispatch('green1').ok);
});

test('放弃救场后失败终态可读档，拒绝道具、推进与再次发车',()=>{
  const game=convoy();
  game.advance(6000);
  assert.equal(game.giveUp(),true);
  const lost=new GameSession(traffic,game.snapshot());
  const state=lost.snapshot();
  assert.equal(lost.useTool('reserve'),null);
  assert.equal(lost.dispatch('purple1').ok,false);
  assert.equal(lost.giveUp(),false);
  lost.advance(7000);
  assert.deepEqual(lost.snapshot(),state);
});

test('拒绝伪造通关、漏失时钟、错色装载或非法停车状态',()=>{
  const game=new GameSession(traffic);
  game.dispatch('red1');
  game.advance(1800);
  const initial=game.snapshot();
  const red=initial.cars.find(c=>c.id==='red1');
  assert.ok(red.load>0);
  for (const corrupt of [
    s=>{s.result='won';}, s=>{delete s.lastEntry;},
    s=>{s.cars.find(c=>c.id==='red1').start=s.time+1;},
    s=>{s.cars.find(c=>c.id==='red1').load++; s.board[0].shift();},
    s=>{s.cars[0].status='waiting';}
  ]) {
    const save=structuredClone(initial);
    corrupt(save);
    assert.throws(()=>new GameSession(traffic,save),/存档/);
  }
});
