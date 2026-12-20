// Reproduce the H5 controller's initial save, retry and pagehide sequences.
// No browser profile, persistent file or player data is accessed.
import assert from 'node:assert/strict';
import { levels } from '../../../../src/levels.mjs';
import { GameSession } from '../../../../src/session.mjs';
import { ProgressStore, SAVE_KEY } from '../../../../src/progress.mjs';

function memory() {
  const data = new Map();
  return {getItem:key => data.get(key) ?? null, setItem:(key,value) => data.set(key,value)};
}
function state(id, truck) {
  const session = new GameSession(levels.find(level=>level.id===id));
  if (truck) {
    assert.ok(session.dispatch(truck).ok);
    session.advance(5000);
    assert.equal(session.snapshot().delivered,4);
  }
  return session.snapshot();
}
function check(scenario,disk,id) {
  const delivered=JSON.parse(disk.getItem(SAVE_KEY))?.saves?.[id]?.state?.delivered;
  const ok=delivered===4;
  console.log(JSON.stringify({scenario,level:id,expected:4,actual:delivered??'missing',ok}));
  if (!ok) process.exitCode=1;
}
{
  const disk=memory();
  const provider=()=>disk;
  const oldTab=new ProgressStore(provider);
  assert.ok(oldTab.save('first',state('first'),[]));
  const newTab=new ProgressStore(provider);
  assert.ok(newTab.save('grove',state('grove','red1'),[]));
  oldTab.save('first',state('first'),[]);
  check('stale-tab',disk,'grove');
}
{
  const disk=memory();
  assert.ok(new ProgressStore(()=>disk).save('first',state('first','first-red'),[]));
  let denied=true;
  const offline=new ProgressStore(()=>{
    if (denied) throw new Error('read blocked');
    return disk;
  });
  const blank=state('first');
  assert.equal(offline.save('first',blank,[]),false);
  denied=false;
  offline.save('first',blank,[]);
  check('retry-after-unreadable-start',disk,'first');
}
