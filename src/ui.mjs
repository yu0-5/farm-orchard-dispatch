import { levels, palette, vehicleTypes } from './levels.mjs';
import { directions } from './parking.mjs';
import { fruitURL, truckURL, TrackView } from './track-view.mjs';

const get = id => document.getElementById(id);
const angles = { up:0,right:90,down:180,left:270 };
const arrows = { up:'向上',right:'向右',down:'向下',left:'向左' };
const statusNames = { exiting:'出库中', queued:'等待入轨', running:'在途', arriving:'正在离轨', waiting:'可再次发车' };
function element(tag,className,content='') {
  return Object.assign(document.createElement(tag),{ className, textContent:content });
}
const signature = values => values.join('|');

export class GameUI {
  track = new TrackView(get('track'));
  #lot = get('lot');
  #slots = get('slots');
  #select = get('level');
  #dialog = get('dialog');
  #carButtons = new Map();
  #parkingSign = '';
  #slotSign = '';
  #scoreSign = '';
  #dialogKey = '';
  #preview = null;
  #buffered = null;
  #commands;

  constructor(commands) {
    this.#commands = commands;
    for (const [index,level] of levels.entries()) this.#select.add(new Option((index+1) + ' · ' + level.name,level.id));
    this.#select.addEventListener('change', () => commands.change(this.#select.value));
    get('restart').onclick = () => commands.restart();
    get('help').onclick = () => commands.help();
    get('pause').onclick = () => commands.pause();
    get('sound').onclick = () => commands.sound();
    get('reserve').onclick = () => commands.tool();
    get('uncover').onclick = () => commands.uncover();
    this.#dialog.addEventListener('cancel', event => {
      event.preventDefault();
      commands.dismiss(this.#dialogKey);
    });
  }
  setLevel(level) {
    this.#select.value = level.id;
    this.#lot.style.setProperty('--cols',level.width);
    this.#lot.style.setProperty('--rows',level.height);
    this.#lot.replaceChildren();
    this.#carButtons.clear();
    this.#preview = this.#buffered = null;
    this.#parkingSign = this.#slotSign = this.#scoreSign = '';
    for (const car of level.trucks) {
      const button = element('button','car');
      button.type = 'button';
      button.dataset.vehicle = car.id;
      button.style.setProperty('--truck-color', palette[car.color].ink);
      button.setAttribute('aria-label',palette[car.color].name + '色' + vehicleTypes[car.capacity].name + '货车，容量 ' + car.capacity + '，' + arrows[car.dir] + '出库');
      button.title = button.getAttribute('aria-label');
      button.onclick = () => this.#commands.dispatch(car.id);
      this.#previewEvents(button,car.id);
      const image = element('img','');
      image.alt = '';
      image.src = truckURL(car.color,car.capacity);
      image.style.transform = 'rotate(' + angles[car.dir] + 'deg)';
      button.append(image,element('span','car-size',car.capacity));
      this.#lot.append(button);
      this.#carButtons.set(car.id,{ button,image });
    }
  }
  render(state,level,clock,buffered) {
    const preview=state.cars.find(car=>car.id===this.#preview && ['parked','waiting'].includes(car.status));
    this.track.render(state,clock,preview?.color);
    if (buffered!==this.#buffered) {
      this.#carButtons.get(this.#buffered)?.button.classList.remove('is-buffered');
      this.#carButtons.get(buffered)?.button.classList.add('is-buffered');
      this.#buffered=buffered;
    }
    this.#carButtons.get('first-red')?.button.classList.toggle('first-move',state.seq===0);
    this.#drawParking(state,level);
    this.#drawSlots(state);
    const scoreSign = signature([state.delivered,state.total,state.result,state.bonusUsed,state.swapUsed]);
    if (scoreSign !== this.#scoreSign) {
      this.#scoreSign = scoreSign;
      const score=state.delivered + ' / ' + state.total;
      get('score').textContent = score;
      get('score-mobile').textContent = score;
      get('bar').max = state.total;
      get('bar').value = state.delivered;
      get('reserve-note').textContent = state.bonusUsed ? '已用完' : '剩余 1 次';
      get('uncover-note').textContent = state.swapUsed ? '已用完' : '剩余 1 次';
    }
    const busy = state.gate || state.cars.some(car => !['waiting','parked','shipped'].includes(car.status));
    get('reserve').disabled = Boolean(busy || state.bonusUsed || state.result!=='playing');
    get('uncover').disabled = Boolean(busy || state.swapUsed || state.result!=='playing');
  }
  targetMode(active) {
    get('uncover').setAttribute('aria-pressed',String(active));
    this.#lot.classList.toggle('targeting',active);
    this.#slots.classList.toggle('targeting',active);
  }
  setSound(enabled) {
    const button=get('sound');
    button.setAttribute('aria-pressed',String(enabled));
    button.title=enabled ? '关闭音效' : '开启音效';
  }
  #drawParking(state,level) {
    const cars = state.cars.filter(car => car.status==='parked' || car.status==='exiting');
    const sign = signature(cars.flatMap(car => [car.id,car.status]));
    if (sign !== this.#parkingSign) {
      const inLot = new Set(cars.map(car => car.id));
      for (const [id,entry] of this.#carButtons) {
        entry.button.hidden = !inLot.has(id);
        entry.button.style.display = inLot.has(id) ? 'grid' : 'none';
      }
      get('vehicles-count').textContent = cars.length + ' 辆待出库';
      this.#parkingSign = sign;
    }
    const cellWidth = this.#lot.clientWidth / level.width, cellHeight = this.#lot.clientHeight / level.height;
    for (const car of cars) {
      const [dx,dy] = directions[car.dir], horizontal = dx !== 0;
      const width = cellWidth*(horizontal?car.length:1), height = cellHeight*(horizontal?1:car.length);
      const entry = this.#carButtons.get(car.id), leaving = car.status === 'exiting';
      const shift = leaving ? car.distance*(state.time-car.exitStart)/(car.until-car.exitStart) : 0;
      if (entry.width!==width || entry.height!==height) {
        entry.width=width;
        entry.height=height;
        entry.button.style.width = width + 'px';
        entry.button.style.height = height + 'px';
        entry.image.style.width = (horizontal ? height*.84 : width*.84) + 'px';
        entry.image.style.height = (horizontal ? width*.87 : height*.88) + 'px';
      }
      if (entry.shift!==shift || entry.cellWidth!==cellWidth || entry.cellHeight!==cellHeight) {
        Object.assign(entry,{shift,cellWidth,cellHeight});
        entry.button.style.left = (car.x+dx*shift)*cellWidth + 'px';
        entry.button.style.top = (car.y+dy*shift)*cellHeight + 'px';
      }
      if (entry.leaving!==leaving) {
        entry.leaving=leaving;
        entry.button.classList.toggle('is-moving',leaving);
        entry.button.disabled = leaving;
      }
    }
  }
  #previewEvents(button,id) {
    const show=()=>{ this.#preview=id; };
    const hide=()=>{ if (this.#preview===id) this.#preview=null; };
    button.addEventListener('pointerenter',show);
    button.addEventListener('pointerleave',hide);
    button.addEventListener('focus',show);
    button.addEventListener('blur',hide);
  }
  #drawSlots(state) {
    const items = state.cars.filter(car => car.slot!==null);
    const sign = signature([state.capacity,...items.flatMap(car => [car.id,car.slot,car.status,car.load])]);
    if (sign === this.#slotSign) return;
    this.#slotSign = sign;
    const focused = document.activeElement?.dataset.slot;
    this.#slots.replaceChildren();
    for (let slot=0;slot<state.capacity;slot++) {
      const car = items.find(item => item.slot===slot);
      const available = car?.status==='waiting';
      const node = element(available ? 'button' : 'div','slot'+(available?' active':''));
      node.append(element('span','slot-no',String(slot+1).padStart(2,'0')));
      if (car) {
        const img = element('img','');
        img.alt = '';
        img.src = truckURL(car.color,car.capacity);
        const detail=element('span','slot-detail');
        detail.append(element('b','',palette[car.color].name + '车  ' + car.load + '/' + car.capacity),element('span','',statusNames[car.status]));
        node.append(img,detail);
        if (available) {
          node.type='button'; node.dataset.waiting=car.id; node.dataset.slot=slot;
          node.setAttribute('aria-label',palette[car.color].name + '车再次发车，装载 ' + car.load + '/' + car.capacity);
          node.onclick=() => this.#commands.dispatch(car.id);
          this.#previewEvents(node,car.id);
        }
      } else node.append(element('span','slot-placeholder','空位'));
      this.#slots.append(node);
    }
    const count=get('slots-count');
    this.#slots.style.setProperty('--slot-capacity',state.capacity);
    count.textContent=items.length+' / '+state.capacity;
    count.classList.toggle('full',items.length===state.capacity);
    if (focused) this.#slots.querySelector('[data-slot="'+focused+'"]')?.focus();
  }
  feedback(message,id,blocker) {
    get('feedback').textContent=message;
    if (!id) return;
    for (const [vehicle,cl] of [[id,'bad'],[blocker,'is-blocker']]) {
      const entry=this.#carButtons.get(vehicle);
      if (!entry) continue;
      clearTimeout(entry[cl]);
      entry.button.classList.add(cl);
      entry[cl]=setTimeout(()=>entry.button.classList.remove(cl),1400);
    }
  }
  modal(key,title,copy,actions,color='green') {
    if (this.#dialog.open && this.#dialogKey===key) return;
    this.closeModal();
    this.#dialogKey=key;
    get('dialog-title').textContent=title;
    get('dialog-text').textContent=copy;
    get('dialog-icon').src=fruitURL(color);
    const buttons=get('dialog-actions');
    buttons.replaceChildren();
    for (const [text,run] of actions) {
      const button=element('button','',text);
      button.type='button'; button.onclick=run; buttons.append(button);
    }
    this.#dialog.showModal();
  }
  closeModal() { if (this.#dialog.open) this.#dialog.close(); this.#dialogKey=''; }
}
