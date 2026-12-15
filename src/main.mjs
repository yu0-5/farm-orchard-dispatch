import { levels, palette } from './levels.mjs';
import { exposedFruit } from './ring.mjs';
import { GameSession } from './session.mjs';
import { GameUI } from './ui.mjs';
import { GameAudio } from './audio.mjs';

const SAVE_KEY = 'orchard-dispatch:v3';
const GUIDE = '点车沿箭头出库，车辆沿路收集临路的同色果蔬。小、中、大车分别装 4、6、8 颗。\n上层卡收空后移开，下层卡解除全部遮挡后才能收。\n未满车回原位，满载驶离才腾位。全部运出即可通关。\n车队停稳后可用道具。「加位」增加一个候车位，「翻果」将同一张已露出的卡片里的同色果换到临路。两种道具各限一次。';
const rejection = {
  blocked:'前方被挡住了。先移走挡路的车。',
  full:'候车位满了。试试再次发出候车区的同色车。',
  exitBusy:'有车正在离开停车场，稍后再试。',
  stalled:'当前候车区没有车能收果。',
  busy:'这辆车现在不能发车。'
};
const persisted = {
  read() {
    try {
      const profile=JSON.parse(localStorage.getItem(SAVE_KEY));
      return profile?.saves && typeof profile.saves==='object' && !Array.isArray(profile.saves) ? profile : null;
    } catch { return null; }
  },
  write(data) {
    try { localStorage.setItem(SAVE_KEY,JSON.stringify(data)); } catch { /* private mode */ }
  }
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
  #profile = persisted.read() ?? { level:levels[0].id, saves:{} };
  #timer;
  #lastFrame = 0;
  #fraction = 0;
  #lastSave = 0;
  constructor() {
    this.#ui = new GameUI({
      dispatch: id => this.dispatch(id), change: id => this.openLevel(id), restart: () => this.start(this.#level.id),
      pause: () => this.pause(), help: () => this.help(), tool: () => this.tool(),
      uncover: () => this.toggleTarget(),
      sound: () => { this.#audio.toggle(); this.#ui.setSound(this.#audio.enabled); },
      dismiss: key => { if (key==='paused' || key==='help') this.resume(); }
    });
    this.#ui.setSound(this.#audio.enabled);
    this.start(this.#profile.level,this.#profile.saves?.[this.#profile.level]);
    document.addEventListener('visibilitychange', () => {
      this.#lastFrame = 0;
      if (document.hidden) this.save();
      else this.syncGate();
    });
    window.addEventListener('pagehide', () => this.save());
    requestAnimationFrame(this.frame);
  }
  openLevel(id) {
    this.save();
    this.start(id,this.#profile.saves?.[id]);
  }
  start(id,saved) {
    clearTimeout(this.#timer);
    this.#level = levels.find(level => level.id===id) ?? levels[0];
    this.#queue = [];
    this.#paused = false;
    this.#targeting = false;
    this.#ui.targetMode(false);
    this.#lastFrame = 0;
    this.#fraction = 0;
    this.#epoch++;
    this.#ui.closeModal();
    this.#ui.track.settle();
    this.#ui.setLevel(this.#level);
    try {
      this.#session = new GameSession(this.#level,saved?.state,this.#epoch);
      if (Array.isArray(saved?.queue)) {
        this.#queue = saved.queue.filter(id => this.#level.trucks.some(car => car.id===id)).slice(0,1);
      }
    } catch {
      this.#session = new GameSession(this.#level,null,this.#epoch);
    }
    this.#ui.feedback(this.#level.tutorial && !this.#session.snapshot().seq
      ? '先点红车，收走路边的草莓。'
      : '点货车，沿路收同色果蔬。');
    this.syncGate();
    this.save();
  }
  save() {
    this.#profile.saves ??= {};
    this.#profile.level = this.#level.id;
    this.#profile.saves[this.#level.id] = { state:this.#session.snapshot(),queue:this.#queue };
    persisted.write(this.#profile);
    this.#lastSave = performance.now();
  }
  syncGate() {
    const gate = this.#session.snapshot().gate;
    if (gate) this.confirm(gate);
  }
  confirm(batch) {
    if (!this.#session.acknowledge(batch)) return;
    clearTimeout(this.#timer);
    this.#ui.track.settleSwap();
    this.save();
  }
  dispatch(id) {
    const state = this.#session.snapshot();
    if (this.#paused || state.result!=='playing') return;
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
    this.#ui.track.animateSwap(batch,clock,confirmed=>this.confirm(confirmed));
    this.#timer=setTimeout(()=>this.confirm(batch),850);
  }
  pause() {
    this.#paused=true;
    this.syncGate();
    this.save();
    this.#ui.modal('paused','已暂停','当前局面会自动保存。',[
      ['继续游戏',()=>this.resume()],['玩法说明',()=>this.help()],['重新开始',()=>this.start(this.#level.id)]
    ]);
  }
  help() {
    this.#paused=true;
    this.syncGate();
    this.save();
    this.#ui.modal('help','怎样运走果蔬', GUIDE,[['继续游戏',()=>this.resume()]]);
  }
  resume() { this.#paused=false; this.#lastFrame=0; this.#ui.closeModal(); }

  showStatus(state) {
    if (state.result==='won') {
      const next=levels[levels.indexOf(this.#level)+1];
      const buttons=next
        ? [['下一关',()=>this.start(next.id)],['再玩一次',()=>this.start(this.#level.id)]]
        : [['再玩一次',()=>this.start(this.#level.id)],['回第一关',()=>this.start(levels[0].id)]];
      this.#ui.modal('won','全部运出','已运出 '+state.total+' 颗果蔬，共发车 '+state.seq+' 次。',buttons);
    } else if (state.result==='lost') {
      this.#ui.modal('lost','运输未完成',this.stallReason(state),[['再试一次',()=>this.start(this.#level.id)]],'orange');
    } else if (!this.#queue.length && this.#session.isStalled() && !this.#targeting) {
      const actions=[];
      if (this.#session.canUseTool('reserve')) actions.push(['使用额外车位',()=>this.tool()]);
      if (state.cars.some(car=>car.status==='waiting'&&this.#session.canUseTool('uncover',car.id))) {
        actions.push(['翻出同色果',()=>this.toggleTarget()]);
      }
      if (!actions.length) {
        this.#session.giveUp();
        this.save();
        return;
      }
      actions.push(['结束本局',()=>{ this.#session.giveUp(); this.save(); }]);
      actions.push(['重新来过',()=>this.start(this.#level.id)]);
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
    const elapsed = this.#lastFrame ? Math.min(50,clock-this.#lastFrame) : 0;
    this.#lastFrame = clock;
    if (!this.#paused && !document.hidden) {
      const current = this.#session.snapshot();
      if (!current.gate) {
        if (this.#queue.length && !current.cars.some(car=>car.status==='exiting')) {
          const id = this.#queue.shift();
          this.dispatch(id);
          this.save();
        }
        this.#fraction += elapsed;
        const whole = Math.floor(this.#fraction);
        this.#fraction -= whole;
        const events=this.#session.advance(whole);
        for (const event of events) {
          if (event.type==='batch') {
            this.playBatch(event.batch,clock);
            if (this.#level.tutorial && event.batch.unlocked?.length) {
              this.#ui.feedback('底下的金果露出来了，可以发黄车。');
            }
          }
        }
        if (events.length) this.save();
      }
      if (this.#session.isActive() && clock-this.#lastSave>1500) this.save();
    }
    const state = this.#session.snapshot();
    this.#ui.render(state,this.#level,clock,this.#queue[0]);
    if (!this.#paused && !document.hidden) this.showStatus(state);
    requestAnimationFrame(this.frame);
  };
}

new GameController();
