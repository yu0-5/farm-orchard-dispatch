import { fruitCount, validateLevel } from './levels.mjs';
import { planExit, validateParking } from './parking.mjs';
import { makeBoard, planCollection, exposedFruit, occupiedCards, cardCovered } from './ring.mjs';
import { orchardCards } from './orchard-layout.mjs';
import { toolRules } from './tools.mjs';

export const timing = { lap: 2450, headway: 525, arrival: 230, parkingCell: 66, refill: 216, flight: 108 };
export const SAVE_VERSION = 3;
export const contactFraction = (sector, count) => .1 + .8 * (sector + .5) / count;
const track = new Set(['exiting', 'queued', 'running', 'arriving']);
const priority = { exitPark: 0, contact: 1, endTrack: 2, arrival: 3, enter: 4 };
const byProgress = (a,b) => a.time-b.time || priority[a.kind]-priority[b.kind] || a.car.seq-b.car.seq;

export class GameSession {
  #state;
  #level;
  constructor(level, save, epoch = 1) {
    validateLevel(level);
    validateParking(level);
    this.#level = level;
    const initial = {
      v: SAVE_VERSION, level: level.id, epoch, time: 0, seq: 0, batches: 0, lastEntry: -timing.headway,
      capacity: level.slots, bonusUsed: false, swapUsed: false, result: 'playing', delivered: 0,
      total: fruitCount(level), gate: null, board: makeBoard(level),
      ...(level.stacked ? {cardReadyAt:orchardCards.map(()=>0)} : {}),
      readyAt: level.rings[0].map(()=>0),
      cars: level.trucks.map(car => ({ ...car, status: 'parked', slot: null, seq: 0, load: 0 }))
    };
    const restored = save?.v === 2 ? {
      ...save, v:SAVE_VERSION, readyAt:initial.readyAt,
      gate:save.gate?.kind === 'swap' ? save.gate : null
    } : save;
    if (restored && !this.#validSave(restored, initial)) throw new Error('存档版本或状态无效');
    this.#state = restored ? structuredClone(restored) : initial;
    this.#state.epoch = epoch;
    if (this.#state.gate) this.#state.gate.epoch = epoch;
  }

  #validSave(save, initial) {
    if (save?.v !== SAVE_VERSION || save.level !== initial.level || !Number.isSafeInteger(save.time) || save.time<0 ||
        !Number.isSafeInteger(save.lastEntry) || save.lastEntry>save.time ||
        !Number.isSafeInteger(save.batches) || save.batches<0 || !Number.isSafeInteger(save.seq) || save.seq<0 ||
        save.total !== initial.total || typeof save.bonusUsed!=='boolean' || typeof save.swapUsed!=='boolean' ||
        !Array.isArray(save.cars) || save.cars.length !== initial.cars.length ||
        !Array.isArray(save.board) || save.board.length !== initial.board.length ||
        !Array.isArray(save.readyAt) || save.readyAt.length !== initial.board.length ||
        save.readyAt.some(time=>!Number.isInteger(time) || time<0 || time>save.time+timing.refill) ||
        !save.board.every(Array.isArray) || !['playing','won','lost'].includes(save.result)) return false;
    if (this.#level.stacked && (!Array.isArray(save.cardReadyAt) || save.cardReadyAt.length!==orchardCards.length ||
        save.cardReadyAt.some(time=>!Number.isInteger(time) || time<0 || time>save.time+timing.refill))) return false;
    const identities = new Map(initial.board.flat().map(fruit => [fruit.id, fruit]));
    const fruits = save.board.flat(), ids = new Set(fruits.map(fruit => fruit?.id));
    if (ids.size !== fruits.length || save.board.some((column,sector)=>column.some(fruit =>
        !fruit || !identities.has(fruit.id) || !fruit.id.startsWith('fruit-'+sector+'-') ||
        identities.get(fruit.id).color !== fruit.color || identities.get(fruit.id).card !== fruit.card))) return false;
    const cargo = new Map();
    for (const fruit of identities.values()) {
      if (!ids.has(fruit.id)) cargo.set(fruit.color,(cargo.get(fruit.color)??0)+1);
    }
    const slots = new Set();
    const orders = new Set();
    if (save.capacity !== initial.capacity + Number(Boolean(save.bonusUsed))) return false;
    let counted = 0, delivered = 0;
    for (let i = 0; i < save.cars.length; i++) {
      const car = save.cars[i], expected = initial.cars[i];
      if (!car || !['id','color','capacity','x','y','dir','length'].every(key => car[key] === expected[key]) ||
          !['parked','waiting','shipped',...track].includes(car.status) ||
          !Number.isInteger(car.load) || car.load < 0 || car.load > car.capacity) return false;
      if (car.status === 'shipped') delivered += car.load;
      if (car.status === 'parked' || car.status === 'shipped') {
        if (car.slot !== null || car.load !== (car.status === 'parked' ? 0 : car.capacity)) return false;
      } else {
        if (!Number.isInteger(car.slot) || car.slot < 0 || car.slot >= save.capacity || slots.has(car.slot)) return false;
        slots.add(car.slot);
      }
      if (car.status!=='parked') {
        if (!Number.isSafeInteger(car.seq) || car.seq<1 || car.seq>save.seq || orders.has(car.seq)) return false;
        orders.add(car.seq);
      }
      if (['waiting','queued'].includes(car.status) && car.load===car.capacity) return false;
      if (car.status==='exiting') {
        const exit=planExit(this.#level,save.cars,car);
        if (car.load!==0 || !exit.ok || exit.distance!==car.distance ||
            !Number.isSafeInteger(car.exitStart) || car.exitStart>save.time || car.until<save.time ||
            car.until!==car.exitStart+car.distance*timing.parkingCell) return false;
      }
      if (car.status==='arriving' && (!Number.isSafeInteger(car.arrivalStart) || car.arrivalStart>save.time ||
          car.until<save.time || car.until!==car.arrivalStart+timing.arrival)) return false;
      if (car.status==='running' && (!Number.isSafeInteger(car.start) || car.start>save.time ||
          car.start+timing.lap<save.time || !Number.isInteger(car.sector) ||
          car.sector < 0 || car.sector > save.board.length)) return false;
      cargo.set(car.color,(cargo.get(car.color)??0)-car.load);
      counted += car.load;
    }
    const moving=save.cars.some(car=>track.has(car.status));
    if ([...cargo.values()].some(value=>value!==0) || (save.result==='won')!==(delivered===save.total) ||
        (save.result!=='playing' && (moving || save.gate)) || (moving && save.gate) ||
        save.cars.filter(car=>car.status==='exiting').length>1) return false;
    return delivered === save.delivered && counted + fruits.length === save.total &&
      (!save.gate || (Number.isInteger(save.gate.id) && save.gate.id === save.batches &&
        save.gate.time === save.time &&
        save.gate.kind === 'swap' && save.swapUsed &&
        Array.isArray(save.gate.swaps) && save.gate.swaps.length > 0));
  }

  snapshot() { return structuredClone(this.#state); }
  hasGate() { return Boolean(this.#state.gate); }
  isExiting() { return this.#state.cars.some(car => car.status==='exiting'); }
  isActive() { return this.#state.cars.some(car => track.has(car.status)); }
  isStalled() {
    const s = this.#state;
    if (s.result !== 'playing' || s.gate || this.isActive()) return false;
    const available=exposedFruit(s);
    const roadsideColors=new Set(s.board.map(column=>column[0]).filter(available).map(fruit=>fruit.color));
    if (s.cars.some(car => car.status === 'waiting' && roadsideColors.has(car.color))) return false;
    if (this.#availableSlot() < 0) return true;
    return !s.cars.some(car => car.status === 'parked' && planExit(this.#level, s.cars, car).ok);
  }
  #availableSlot() {
    const s = this.#state;
    const used = new Set(s.cars.map(car => car.slot));
    for (let slot = 0; slot < s.capacity; slot++) if (!used.has(slot)) return slot;
    return -1;
  }
  inspectDispatch(id) {
    const s = this.#state;
    if (s.result !== 'playing' || s.gate) return { ok: false, reason: 'busy' };
    const car = s.cars.find(item => item.id === id);
    if (car?.status === 'waiting') {
      if (this.isStalled()) return { ok: false, reason: 'stalled' };
      return { ok: true };
    }
    if (car?.status !== 'parked') return { ok: false, reason: 'busy' };
    const slot = this.#availableSlot();
    if (slot < 0) return { ok: false, reason: 'full' };
    const plan = planExit(this.#level, s.cars, car);
    if (!plan.ok) return plan;
    if (s.cars.some(item => item.status === 'exiting')) return { ok: false, reason: 'exitBusy' };
    return { ...plan, slot };
  }

  dispatch(id) {
    const admission = this.inspectDispatch(id);
    if (!admission.ok) return admission;
    const s = this.#state;
    const car = s.cars.find(item => item.id === id);
    if (car.status === 'waiting') {
      car.status = 'queued';
      car.seq = ++s.seq;
      return { ok: true };
    }
    const { slot, distance } = admission;
    Object.assign(car, {
      status: 'exiting', slot, seq: ++s.seq, distance, exitStart: s.time,
      until: s.time + distance * timing.parkingCell
    });
    return { ok: true };
  }

  #milestones() {
    const s = this.#state;
    const milestones = [];
    for (const car of s.cars) {
      if (car.status === 'exiting') milestones.push({ car, kind: 'exitPark', time: car.until });
      if (car.status === 'arriving') milestones.push({ car, kind: 'arrival', time: car.until });
      if (car.status === 'running') {
        if (car.sector < s.board.length) {
          const progress = contactFraction(car.sector, s.board.length);
          milestones.push({ car, kind: 'contact', time: car.start + Math.round(progress * timing.lap) });
        } else {
          milestones.push({ car, kind: 'endTrack', time: car.start + timing.lap });
        }
      }
    }
    const feeder = s.cars.filter(car => car.status === 'queued' || car.status === 'exiting')
      .sort((a,b) => a.seq - b.seq)[0];
    if (feeder?.status === 'queued') {
      milestones.push({ car: feeder, kind: 'enter', time: Math.max(s.time, s.lastEntry + timing.headway) });
    }
    return milestones.sort(byProgress)[0];
  }

  advance(milliseconds) {
    const s = this.#state;
    if (s.result !== 'playing' || s.gate || !this.isActive()) return [];
    const end = s.time + Math.max(0, Math.floor(milliseconds));
    const events = [];
    while (s.result === 'playing' && !s.gate && this.isActive()) {
      const next = this.#milestones();
      if (!next || next.time > end) { s.time = end; break; }
      s.time = next.time;
      this.#resolve(next, events);
    }
    return events;
  }

  #resolve({ car, kind }, events) {
    const s = this.#state;
    switch (kind) {
      case 'exitPark': car.status = 'queued'; break;
      case 'enter':
        Object.assign(car, { status: 'running', start: s.time, sector: 0 });
        s.lastEntry = s.time;
        break;
      case 'endTrack':
        Object.assign(car, { status: 'arriving', arrivalStart: s.time, until: s.time + timing.arrival });
        break;
      case 'arrival':
        if (car.load === car.capacity) {
          Object.assign(car, { status: 'shipped', slot: null });
          s.delivered += car.load;
          events.push({ type: 'delivered', vehicle: car.id });
          if (s.delivered === s.total) s.result = 'won';
        } else {
          car.status = 'waiting';
          events.push({ type: 'waiting', vehicle: car.id });
        }
        break;
      case 'contact': {
        const sector = car.sector++;
        if (s.time < s.readyAt[sector]) break;
        const plan = planCollection(s.board[sector],car,exposedFruit(s));
        if (!plan) break;
        // Plan has no open side effects. This is the single, synchronous commit.
        s.board[sector] = plan.remaining;
        car.load++;
        s.readyAt[sector] = plan.moves.length ? s.time + timing.refill : s.time;
        const unlocked = [];
        if (s.cardReadyAt) {
          const occupied=occupiedCards(s.board);
          if (!occupied.has(plan.fruit.card)) {
            for (const card of orchardCards) {
              if (occupied.has(card.id) && card.blockers.includes(plan.fruit.card) && !cardCovered(card.id,occupied)) {
                s.cardReadyAt[card.id]=s.time+timing.refill;
                unlocked.push(card.id);
              }
            }
          }
        }
        const batch = {
          id: ++s.batches, epoch: s.epoch, time: s.time, kind: 'collect', sector, vehicle: car.id,
          fruit: plan.fruit, moves: plan.moves, unlocked, cargoIndex:car.load-1, capacity:car.capacity
        };
        events.push({ type: 'batch', batch: structuredClone(batch) });
        break;
      }
    }
  }

  acknowledge({ id, epoch }) {
    const s = this.#state;
    if (s.gate?.id !== id || s.epoch !== epoch) return false;
    s.gate = null;
    return true;
  }

  canUseTool(id,vehicleId) { return Boolean(this.#toolPlan(id,vehicleId)); }
  uncoverTargets() {
    const s=this.#state;
    if (s.result!=='playing' || s.swapUsed || s.gate || this.isActive()) return [];
    const waitingOnly=this.isStalled();
    const available=exposedFruit(s);
    return s.cars.filter(car=>(!waitingOnly || car.status==='waiting') &&
      toolRules.uncover.plan(s,car,available)).map(car=>car.id);
  }
  #toolPlan(id,vehicleId) {
    const s=this.#state;
    if (s.gate || this.isActive()) return null;
    const car=s.cars.find(car=>car.id===vehicleId);
    if (id==='uncover' && car?.status!=='waiting' && this.isStalled()) return null;
    return toolRules[id]?.plan(s,car,exposedFruit(s));
  }

  useTool(id, vehicleId) {
    const s = this.#state;
    const delta = this.#toolPlan(id,vehicleId);
    if (!delta) return null;
    if (id === 'reserve') {
      s.capacity += delta.slotBonus;
      s.bonusUsed = true;
      return { type:'reserve' };
    }
    const swaps=delta.swaps.map(({sector,depth}) => {
      const column=s.board[sector];
      const moves=[{ fruit:column[0], from:0, to:depth }, { fruit:column[depth], from:depth, to:0 }];
      for (const {fruit,to} of moves) column[to] = fruit;
      return {sector,moves};
    });
    s.swapUsed = true;
    s.gate = { id:++s.batches, epoch:s.epoch, time:s.time, kind:'swap', swaps };
    return { type:'batch',batch:structuredClone(s.gate) };
  }
  giveUp() {
    if (!this.isStalled()) return false;
    this.#state.result = 'lost';
    return true;
  }
}
