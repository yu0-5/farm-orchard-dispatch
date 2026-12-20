import { levels, palette } from './levels.mjs';
import { exposedFruit } from './ring.mjs';
import { GameSession } from './session.mjs';
import { GameUI } from './ui.mjs';
import { GameAudio } from './audio.mjs';
import { ProgressStore } from './progress.mjs';

const GUIDE = '点车沿箭头出库，车辆沿路收集临路的同色果蔬。小、中、大车分别装 4、6、8 颗。\n上层卡收空后移开，下层卡解除全部遮挡后才能收。\n未满车回原位，满载驶离才腾位。全部运出即可通关。\n车队停稳后可用道具。「加位」增加一个候车位，「翻果」将同一张已露出的卡片里的同色果换到临路。两种道具各限一次。';
const rejection = {
  blocked:'前方被挡住了。先移走挡路的车。',
  full:'候车位满了。试试再次发出候车区的同色车。',
  exitBusy:'有车正在离开停车场，稍后再试。',
  stalled:'当前候车区没有车能收果。',
  busy:'这辆车现在不能发车。'
};
class GameController {
  #level = levels[0];
  #session;
  #ui;
  #audio = new GameAudio();
  #epoch = 0;
  #paused = false;
  #targeting = false;
  #queue = [];
  #store = new ProgressStore();
  #background = document.hidden;
  #frameId = null;
  #restartOrigin;
  #saved = true;
  #timer;
  #lastFrame = 0;
  #fraction = 0;
  #lastSave = 0;
  constructor() {
    this.#ui = new GameUI({
      dispatch: id => this.dispatch(id), change: id => this.openLevel(id), restart: () => this.restart(),
      invalidate: () => this.wake(),
      retry: () => {
        const epoch=this.#epoch;
        if (this.save() && epoch===this.#epoch) this.#ui.feedback('进度已保存。');
      },
      inspect: id => this.#session.inspectDispatch(id),
      pause: () => this.pause(), help: () => this.help(), tool: () => this.tool(),
      uncover: () => this.toggleTarget(),
      sound: () => { this.#audio.toggle(); this.#ui.setSound(this.#audio.enabled); },
      dismiss: key => {
        if (key==='restart') this.cancelRestart();
        else if (key==='paused' || key==='help') this.resume();
      }
    });
    this.#ui.setSound(this.#audio.enabled);
    const id = this.#store.profile.level ?? levels[0].id;
    this.start(id,this.#store.profile.saves[id]);
    document.addEventListener('visibilitychange', () => this.setBackground(document.hidden));
    window.addEventListener('pagehide', () => this.setBackground(true));
    window.addEventListener('pageshow', () => this.setBackground(document.hidden));
  }
  wake() {
    if (!this.#background && this.#frameId===null) this.#frameId=requestAnimationFrame(this.frame);
  }
  setBackground(hidden) {
    if (hidden===this.#background) return;
    this.#background=hidden;
    this.#lastFrame=0;
    if (hidden) {
      if (this.#frameId!==null) cancelAnimationFrame(this.#frameId);
      this.#frameId=null;
      this.#ui.cancelTouch();
      this.#audio.suspend();
      this.syncGate();
      this.save();
    } else {
      if (!this.#saved) this.save();
      this.#audio.restore();
      this.wake();
    }
  }
  openLevel(id, replayFinished=false) {
    this.save();
    if (this.#store.conflict) return;
    const saved=this.#store.profile.saves[id];
    this.start(id,replayFinished && ['won','lost'].includes(saved?.state?.result) ? null : saved);
  }
  start(id,saved) {
    clearTimeout(this.#timer);
    this.#level = levels.find(level => level.id===id) ?? levels[0];
    this.#queue = [];
    this.#paused = false;
    this.#restartOrigin = null;
    this.#targeting = false;
    this.#ui.targetMode(false);
    this.#lastFrame = 0;
    this.#fraction = 0;
    this.#epoch++;
    this.#ui.closeModal();
    this.#ui.track.settle();
    this.#ui.setLevel(this.#level);
    let notice = this.#store.recovered
      ? (saved ? '已从备份恢复进度。' : '存档损坏，已重新开始。') : '';
    this.#store.recovered = false;
    try {
      if (saved && !saved.state) throw new Error('缺少关卡快照');
      this.#session = new GameSession(this.#level,saved?.state,this.#epoch);
    } catch {
      saved = this.#store.backup(this.#level.id);
      try {
        if (!saved?.state) throw new Error('无备份');
        this.#session = new GameSession(this.#level,saved.state,this.#epoch);
        notice = '当前关存档异常，已恢复最近的备份。';
      } catch {
        saved = null;
        this.#session = new GameSession(this.#level,null,this.#epoch);
        notice = '当前关存档损坏，已重新开始。';
      }
    }
    const current=this.#session.snapshot();
    const pending=Array.isArray(saved?.queue) ? saved.queue[0] : null;
    if (current.result==='playing' && current.cars.some(car=>car.id===pending && ['parked','waiting'].includes(car.status))) {
      this.#queue=[pending];
    }
    this.#ui.feedback(notice || (this.#level.tutorial && !current.seq
      ? '先点红车，收走路边的草莓。'
      : '点货车，沿路收同色果蔬。'));
    this.syncGate();
    this.save();
  }
  save(state = this.#session.snapshot()) {
    this.#saved=this.#store.save(this.#level.id,state,this.#queue,{passive:this.#background});
    this.#ui.saved(this.#saved);
    this.#lastSave = performance.now();
    if (this.#saved && this.#store.restoreId) {
      const id=this.#store.restoreId;
      this.start(id,this.#store.profile.saves[id]);
      this.#ui.feedback('已恢复保存的关卡进度。');
    }
    this.wake();
    return this.#saved;
  }
  showConflict() {
    this.#paused=true;
    this.#lastFrame=0;
    this.#ui.cancelTouch();
    const {id,local,remote}=this.#store.conflict;
    const describe=entry=>entry.state.delivered+' / '+entry.state.total+' 颗，发车 '+entry.state.seq+' 次';
    const choose=choice=>{
      const before=this.#store.conflict;
      if (!this.#store.resolve(choice)) {
        this.#ui.closeModal();
        if (this.#store.conflict!==before) {
          this.showConflict();
          return;
        }
        this.#ui.modal('conflict-error','暂时无法保存','请检查存储权限，再重新选择进度。',[
          ['重新选择',()=>this.showConflict()]
        ],'orange');
        return;
      }
      this.start(id,this.#store.profile.saves[id]);
    };
    const name=levels.find(level=>level.id===id)?.name ?? '当前关卡';
    this.#ui.modal('conflict',name+'有两份进度',
      '原存档已运出 '+describe(remote)+'\n本页已运出 '+describe(local)+'\n请选择要继续的进度。\n另一份会保留为备份。',[
        ['继续原存档',()=>choose('remote')],['继续本页',()=>choose('local')]
      ],'orange');
  }
  syncGate() {
    const gate = this.#session.snapshot().gate;
    if (gate) this.confirm(gate);
  }
  confirm(batch) {
    if (!this.#session.acknowledge(batch)) return;
    clearTimeout(this.#timer);
    // A lost animation frame must not keep the scheduler marked busy.
    if (this.#frameId!==null) cancelAnimationFrame(this.#frameId);
    this.#frameId=null;
    this.#lastFrame=0;
    this.#ui.track.settleSwap();
    this.save();
  }
  dispatch(id) {
    const state = this.#session.snapshot();
    if (this.#background || this.#paused || state.result!=='playing') return;
    this.#audio.unlock();
    if (this.#targeting) {
      const car=state.cars.find(item=>item.id===id);
      if (this.#session.isStalled() && car?.status!=='waiting') {
        this.#ui.feedback('已经卡住，请选择候车区的货车。');
        return;
      }
      const result=this.#session.useTool('uncover',id);
      if (!result) {
        this.#ui.feedback('这辆车货源已足，或没有可换出的同色果。请另选一辆。');
        return;
      }
      this.toggleTarget();
      this.#ui.feedback('同色果蔬已换到临路位置，可以发车收集。');
      this.playBatch(result.batch,performance.now());
      this.save();
      return;
    }
    if (this.#queue.length) {
      if (this.#queue[0]!==id) this.#ui.feedback('下一辆已排队，出库后即可继续选车。');
      return;
    }
    const result = this.#session.dispatch(id);
    if (state.gate || result.reason==='exitBusy') {
      this.#queue.push(id);
      this.#ui.feedback(state.gate ? '已排队，翻果结束后发车。' : '已排队，前车驶离停车场后发车。');
      this.save();
      return;
    }
    if (result.ok) {
      this.#audio.dispatch(state.cars.find(car=>car.id===id).capacity);
      this.#ui.feedback(this.#level.tutorial && id==='first-red'
        ? '红车出库后，黄车的箭头方向就通了。'
        : '已发车。满载驶出后腾出车位。');
      this.save();
    } else {
      const blocker=state.cars.find(car=>car.id===result.blocker);
      this.#ui.feedback(blocker ? '出口被'+palette[blocker.color].name+'车挡住了。' : rejection[result.reason],id,result.blocker);
    }
  }
  tool() {
    if (this.#background || this.#paused) return;
    if (!this.#session.useTool('reserve')) {
      this.#ui.feedback('车队停稳后可使用额外车位。');
      return;
    }
    if (this.#targeting) this.toggleTarget();
    this.#ui.closeModal();
    this.#ui.feedback('已增加一个候车位。');
    this.save();
  }
  toggleTarget() {
    if (this.#background || this.#paused) return;
    if (!this.#targeting && !this.#session.uncoverTargets().length) {
      this.#ui.feedback('当前没有可翻出的果蔬。');
      return;
    }
    this.wake();
    this.#targeting=!this.#targeting;
    this.#ui.targetMode(this.#targeting);
    if (this.#targeting) {
      this.#ui.closeModal();
      this.#ui.feedback(this.#session.isStalled()
        ? '点一辆候车区货车，翻出与它同色的果蔬。'
        : '点一辆停车场或候车区货车，翻出与它同色的果蔬。');
    } else this.#ui.feedback('沿车头箭头方向驶出，去收集同色果蔬。');
  }
  playBatch(batch,clock) {
    if (batch.kind === 'collect') {
      this.#ui.track.collect(batch,landed=>this.#audio.pickup(landed.cargoIndex+1,landed.capacity));
      return;
    }
    this.#timer=setTimeout(()=>this.confirm(batch),850);
    try {
      this.#ui.track.animateSwap(batch,clock,confirmed=>this.confirm(confirmed));
    } catch {
      this.confirm(batch);
    }
  }
  restart(origin='game') {
    const state=this.#session.snapshot();
    if (!state.seq && !state.bonusUsed && !state.swapUsed && !this.#queue.length) {
      this.start(this.#level.id);
      return;
    }
    this.#restartOrigin=origin;
    this.#paused=true;
    this.#lastFrame=0;
    this.syncGate();
    this.save();
    this.#ui.modal('restart','重新开始本关？',
      '已运出 '+state.delivered+' / '+state.total+' 颗。重开会清空本关进度，其他关卡不受影响。',[
        ['取消',()=>this.cancelRestart()],['确认重开',()=>this.start(this.#level.id)]
      ],'orange');
  }
  cancelRestart() {
    if (this.#restartOrigin==='pause') this.pause();
    else this.resume();
  }
  pause() {
    this.#paused=true;
    this.syncGate();
    this.save();
    this.#ui.modal('paused','已暂停',this.#saved ? '当前进度已保存。' : '保存失败，进度暂存在本页。请勿刷新或关闭。',[
      ['继续游戏',()=>this.resume()],['玩法说明',()=>this.help()],['重新开始',()=>this.restart('pause')]
    ]);
  }
  help() {
    this.#paused=true;
    this.syncGate();
    this.save();
    this.#ui.modal('help','怎样运走果蔬', GUIDE,[['继续游戏',()=>this.resume()]]);
  }
  resume() { this.#paused=false; this.#lastFrame=0; this.#ui.closeModal(); this.wake(); }

  showStatus(state) {
    if (state.result==='won') {
      const next=levels[levels.indexOf(this.#level)+1];
      const buttons=next
        ? [['下一关',()=>this.openLevel(next.id,true)],['再玩一次',()=>this.start(this.#level.id)]]
        : [['再玩一次',()=>this.start(this.#level.id)],['回第一关',()=>this.openLevel(levels[0].id,true)]];
      this.#ui.modal('won','全部运出','已运出 '+state.total+' 颗果蔬，共发车 '+state.seq+' 次。',buttons);
    } else if (state.result==='lost') {
      this.#ui.modal('lost','运输未完成',this.stallReason(state),[['再试一次',()=>this.start(this.#level.id)]],'orange');
    } else if (!this.#queue.length && this.#session.isStalled() && !this.#targeting) {
      const actions=[];
      if (this.#session.canUseTool('reserve')) actions.push(['使用额外车位',()=>this.tool()]);
      if (this.#session.uncoverTargets().length) {
        actions.push(['翻出同色果',()=>this.toggleTarget()]);
      }
      if (!actions.length) {
        this.#session.giveUp();
        this.save();
        return;
      }
      actions.push(['结束本局',()=>{ this.#session.giveUp(); this.save(); }]);
      actions.push(['重新来过',()=>this.restart()]);
      this.#ui.modal('stalled','候车区卡住了',this.stallReason(state),actions,'yellow');
    }
  }

  stallReason(state) {
    const available=exposedFruit(state);
    const colors=new Set(state.board.map(column=>column[0]).filter(available).map(fruit=>fruit.color));
    const occupied=state.cars.filter(car=>car.slot!==null).length;
    const roadside=[...colors].map(color=>palette[color].fruit).join('、');
    return occupied===state.capacity
      ? '候车位 '+occupied+'/'+state.capacity+'。路边还有'+roadside+'，候车车辆都收不到这些果蔬。'
      : '停车场的出库路线已受阻，候车车辆也没有临路的同色果可收。';
  }
  frame = clock => {
    this.#frameId=null;
    if (this.#background || document.hidden) return;
    if (this.#store.conflict) {
      // A reload can restore the conflict before the board has ever been drawn.
      this.#ui.render(this.#session.snapshot(),this.#level,clock,this.#queue[0],this.#session.uncoverTargets());
      this.showConflict();
      return;
    }
    const epoch=this.#epoch;
    const elapsed = this.#lastFrame ? Math.min(50,Math.max(0,clock-this.#lastFrame)) : 0;
    let checkpoint=false;
    if (!this.#paused && !this.#session.hasGate()) {
      if (this.#queue.length && !this.#session.isExiting()) {
        this.dispatch(this.#queue.shift());
        checkpoint=true;
      }
      this.#fraction += elapsed;
      const whole = Math.floor(this.#fraction);
      this.#fraction -= whole;
      for (const event of this.#session.advance(whole)) {
        if (event.type==='batch') {
          this.playBatch(event.batch,clock);
          if (this.#level.tutorial && event.batch.unlocked?.length) {
            this.#ui.feedback('底下的金果露出来了，可以发黄车。');
          }
        } else {
          checkpoint=true;
        }
      }
    }
    const state = this.#session.snapshot();
    const active=this.#session.isActive();
    if (checkpoint || (active && clock-this.#lastSave>500)) this.save(state);
    if (epoch!==this.#epoch || this.#store.conflict) return;
    this.#ui.render(state,this.#level,clock,this.#queue[0],this.#session.uncoverTargets());
    if (!this.#paused && !active && !state.gate) this.showStatus(state);
    const running=!this.#paused && (active || state.gate || this.#queue.length);
    this.#lastFrame=running ? clock : 0;
    if (running) this.wake();
  };
}

new GameController();
