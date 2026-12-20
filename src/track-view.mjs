import { timing } from './session.mjs';
import { boardSize, cardSize, orchardCards, roadside, offset, route } from './orchard-layout.mjs';
import { cardCovered, exposedFruit } from './ring.mjs';
import { palette, vehicleTypes } from './levels.mjs';

const {width:W,height:H}=boardSize;
const portraitView={width:500,height:530,start:25};
const pi=Math.PI, TAU=pi*2;
const clamp = n => Math.min(1, Math.max(n, 0));
const ease = n => 1 - (1 - clamp(n)) ** 3;
const lerp = (a,b,t) => a + (b-a)*t;
const mixPoint = (a,b,t) => ({ x: lerp(a.x,b.x,t), y: lerp(a.y,b.y,t) });

function roadPath(ctx) {
  ctx.beginPath();
  let p = route(0);
  ctx.moveTo(p.x,p.y);
  for (let i=1; i<=120; i++) {
    p = route(i/120);
    ctx.lineTo(p.x,p.y);
  }
}
function paintRoad(ctx) {
  ctx.lineJoin = 'round';
  for (const [width, color] of [[63,'#768d5141'],[57,'#687647'],[54,'#ede1b0'],[45,'#46524a'],[40,'#626b59']]) {
    roadPath(ctx);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  roadPath(ctx);
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6,9]);
  ctx.strokeStyle = '#ede1b088';
  ctx.stroke();
  ctx.setLineDash([]);
  for (const progress of [.045,.18,.34,.53,.72,.87,.955]) {
    const p = route(progress), q = route(progress + .005);
    ctx.save();
    ctx.translate(p.x,p.y);
    ctx.rotate(Math.atan2(q.y-p.y,q.x-p.x));
    ctx.fillStyle = '#f2edc7dc';
    ctx.beginPath();
    ctx.moveTo(-7,-3); ctx.lineTo(0,-3); ctx.lineTo(0,-7);
    ctx.lineTo(10,0); ctx.lineTo(0,7); ctx.lineTo(0,3); ctx.lineTo(-7,3);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

}

const assetURL = name => globalThis.orchardAssets?.[name] ?? './assets/' + name;
export const fruitURL = color => assetURL('fruit-' + color + '.webp');
export const truckURL = (color, capacity) => assetURL('truck-' + color + '-' + vehicleTypes[capacity].sprite + '.webp');

const fruitPoint = (point,depth)=>offset(point,43+depth*29);
const cardPoint=(card,sector,depth)=>offset(card,(depth-.5)*26,
  (1-sector%cardSize.columns)*(card.width-10)/cardSize.columns);
function pose(car,time) {
  const fraction = car.status === 'running' ? clamp((time-car.start)/timing.lap) : 1;
  const arrive = car.status === 'arriving' ? clamp((time-car.arrivalStart)/timing.arrival) : 0;
  const point = route(fraction), next = route(fraction===1 ? .997 : fraction+.003);
  const turn = Math.atan2(next.y-point.y,next.x-point.x) + (fraction===1 ? pi : 0) + pi/2;
  return { x:point.x+arrive*13,y:point.y,turn,arrive,size:vehicleTypes[car.capacity].trackSize };
}
function cargoPoint(pose, index) {
  const left=(index%2-.5)*10, down=pose.size*.07+Math.floor(index/2)*7;
  return { x:pose.x+Math.cos(pose.turn)*left-Math.sin(pose.turn)*down,
           y:pose.y+Math.sin(pose.turn)*left+Math.cos(pose.turn)*down };
}

function paintImage(ctx, image, x, y, w, h = w) {
  const width=image?.naturalWidth ?? image?.width;
  const height=image?.naturalHeight ?? image?.height;
  if (!width || !height) return;
  const scale = Math.min(w/width,h/height);
  const dw = width * scale, dh = height * scale;
  ctx.drawImage(image,x-dw/2,y-dh/2,dw,dh);
}
const load = url => Object.assign(new Image(),{src:url});

export class TrackView {
  #canvas;
  #ctx;
  #board;
  #fruit = {};
  #shadedFruit = {};
  #truck = {};
  #effect;
  #collections = new Map();
  #lastFrame = '';
  #isPortrait;
  #reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(canvas, invalidate) {
    this.#canvas = canvas;
    this.#ctx = canvas.getContext('2d');
    this.#board = document.createElement('canvas');
    this.#board.width = W * 2;
    this.#board.height = H * 2;
    const background = this.#board.getContext('2d');
    background.scale(2,2);
    paintRoad(background);
    for (const color of Object.keys(palette)) {
      const fruit=this.#fruit[color]=load(fruitURL(color));
      fruit.addEventListener('load',()=>{
        this.#lastFrame='';
        const shaded=document.createElement('canvas');
        shaded.width=fruit.naturalWidth;
        shaded.height=fruit.naturalHeight;
        const ctx=shaded.getContext('2d');
        ctx.filter='saturate(.86) brightness(.76)';
        ctx.drawImage(fruit,0,0);
        this.#shadedFruit[color]=shaded;
        invalidate();
      },{once:true});
      for (const capacity of [4,6,8]) {
        const image=this.#truck[color+capacity]=load(truckURL(color,capacity));
        image.addEventListener('load',()=>{ this.#lastFrame=''; invalidate(); },{once:true});
      }
    }
  }
  animateSwap(batch, started, finished) {
    this.#effect = { batch, started, finished, length:this.#reduced ? 80 : 410 };
  }
  collect(batch, landed) {
    this.#collections.set(batch.sector,{ batch, landed, sounded:false });
  }
  settleSwap() { this.#effect = null; this.#lastFrame=''; }
  settle() { this.settleSwap(); this.#collections.clear(); }

  render(state, clock, color) {
    const portrait=document.documentElement.classList.contains('portrait-layout');
    if (portrait!==this.#isPortrait) {
      this.#isPortrait=portrait;
      const {width,height}=portrait ? portraitView : boardSize;
      this.#canvas.width=width*2;
      this.#canvas.height=height*2;
      this.#ctx.scale(2,2);
      this.#lastFrame='';
    }
    const signature=[state.epoch,state.time,state.batches,color].join('/');
    if (!this.#effect && this.#lastFrame===signature) return;
    this.#lastFrame=signature;
    const ctx = this.#ctx;
    ctx.clearRect(0,0,this.#canvas.width/2,this.#canvas.height/2);
    ctx.save();
    if (portrait) {
      // Rotate the view only. Contact points and card blocking still use the same board.
      ctx.translate(portraitView.width,-portraitView.start);
      ctx.rotate(pi/2);
    }
    ctx.drawImage(this.#board,0,0,W,H);
    const effect = this.#effect;
    const swap = effect?.batch.id === state.gate?.id && effect?.batch.epoch === state.gate?.epoch ? effect : null;
    const swapElapsed = swap ? clock-swap.started : 0;
    const flights=[];
    const pending=new Map();
    const isExposed=color ? exposedFruit(state) : null;
    const moving = state.cars.filter(car => car.status==='running' || car.status==='arriving');
    const movingById = new Map(moving.map(car=>[car.id,car]));
    const land = this.#reduced ? 43 : timing.flight;
    if (state.cardReadyAt) this.#drawCards(state,swap,swapElapsed);
    for (let sector=0; sector<state.board.length; sector++) {
      const column = state.board[sector];
      const roadsidePoint=roadside((sector+.5)/state.board.length);
      const collection = this.#collections.get(sector);
      const elapsed=collection ? state.time-collection.batch.time : 0;
      const refill = collection && elapsed < timing.refill;
      const swapping = swap?.batch.swaps.find(item=>item.sector===sector);
      const step = state.board.length===20 ? 30 : 36;
      const front=column[0];
      for (let depth=state.cardReadyAt ? -1 : column.length-1; depth>=0; depth--) {
        const fruit = column[depth];
        let drawDepth = depth;
        if (refill) {
          const slide = this.#reduced ? 1 : ease((elapsed-42-depth*13)/147);
          drawDepth = lerp(depth+1,depth,slide);
        }
        const move = swapping?.moves.find(item=>item.fruit.id===fruit.id);
        if (move) drawDepth = lerp(move.from,move.to,this.#reduced ? 1 : ease(swapElapsed/410));
        const point = fruitPoint(roadsidePoint,drawDepth);
        if (move && !this.#reduced) {
          const offset=Math.sin(clamp(swapElapsed/410)*pi)*(move.from===0 ? 17 : -17);
          point.x += roadsidePoint.tx*offset;
          point.y += roadsidePoint.ty*offset;
        }
        this.#drawFruit(fruit,point,step+drawDepth*3.5,1);
      }
      if (!state.cardReadyAt && isExposed && front?.color===color && state.time>=state.readyAt[sector] && isExposed(front)) {
        this.#drawPreview(fruitPoint(roadsidePoint,0),step+8);
      }
      if (!collection) continue;
      const car=movingById.get(collection.batch.vehicle);
      if (car && elapsed < land) {
        const index=collection.batch.cargoIndex;
        if (!pending.has(car.id)) pending.set(car.id,new Set());
        pending.get(car.id).add(index);
      }
      if (elapsed>=land && !collection.sounded) {
        collection.sounded=true;
        if (car) collection.landed(collection.batch);
      }
      if (car && elapsed<land+64) {
        const target=cargoPoint(pose(car,state.time),collection.batch.cargoIndex);
        const fruit=collection.batch.fruit;
        const from=state.cardReadyAt ? cardPoint(orchardCards[fruit.card],sector,0) : fruitPoint(roadsidePoint,0);
        flights.push({elapsed,from,target,fruit});
      }
      if (elapsed>=timing.refill) this.#collections.delete(sector);
    }
    if (color && state.cardReadyAt) {
      for (const [sector,column] of state.board.entries()) {
        const front=column[0];
        if (front?.color===color && state.time>=state.readyAt[sector] && isExposed(front)) {
          this.#drawPreview(cardPoint(orchardCards[front.card],sector,0),28);
        }
      }
    }
    moving.sort((a,b) => b.seq-a.seq);
    moving.forEach(car => this.#drawTruck(car,state.time,pending.get(car.id)));
    for (const flight of flights) {
      if (flight.elapsed<land) {
        const t=clamp(flight.elapsed/land), point=mixPoint(flight.from,flight.target,ease(t));
        if (!this.#reduced) point.y -= Math.sin(t*pi)*22;
        this.#drawFruit(flight.fruit,point,34-24*t,1);
      } else if (!this.#reduced) this.#spark(flight.target,clamp((flight.elapsed-land)/64));
    }
    ctx.restore();
    if (swap && swapElapsed>=swap.length) {
      this.#effect=null;
      swap.finished(swap.batch);
    }
  }
  #drawCards(state,swap,swapElapsed) {
    const fruitByCard=new Map();
    for (const [sector,column] of state.board.entries()) {
      const depths=new Map();
      for (const fruit of column) {
        const depth=depths.get(fruit.card) ?? 0;
        depths.set(fruit.card,depth+1);
        if (!fruitByCard.has(fruit.card)) fruitByCard.set(fruit.card,[]);
        fruitByCard.get(fruit.card).push({fruit,depth,sector});
      }
    }
    const fading=new Map();
    if (!this.#reduced) {
      for (const {batch} of this.#collections.values()) {
        const card=batch.fruit.card;
        const elapsed=state.time-batch.time;
        if (!fruitByCard.has(card) && elapsed<140) {
          fading.set(card,Math.max(fading.get(card)??0,1-clamp(elapsed/140)));
        }
      }
    }
    const occupied=new Set(fruitByCard.keys());
    const backToFront=[...orchardCards].sort((a,b)=>b.blockers.length-a.blockers.length || a.id-b.id);
    for (const card of backToFront) {
      const items=fruitByCard.get(card.id);
      const opacity=items ? 1 : fading.get(card.id);
      if (!opacity) continue;
      const ready=state.cardReadyAt[card.id];
      const shade=cardCovered(card.id,occupied) ? 1 : clamp((ready-state.time)/timing.refill);
      this.#drawTray(card,shade,opacity);
      for (const {fruit,depth,sector} of items??[]) {
        let position=depth;
        const collection=this.#collections.get(sector);
        if (collection?.batch.fruit.card===card.id && !this.#reduced) {
          const elapsed=state.time-collection.batch.time;
          position=lerp(depth+1,depth,ease((elapsed-42)/147));
        }
        const move=swap?.batch.swaps.find(item=>item.sector===sector)?.moves.find(item=>item.fruit.id===fruit.id);
        if (move) position=lerp(move.from,move.to,this.#reduced ? 1 : ease(swapElapsed/410));
        const point=cardPoint(card,sector,position);
        if (move && !this.#reduced) {
          const shift=Math.sin(clamp(swapElapsed/410)*pi)*(move.from===0 ? 11 : -11);
          point.x+=card.tx*shift;
          point.y+=card.ty*shift;
        }
        this.#drawFruit(fruit,point,24,1,shade);
      }
    }
  }
  #drawTray(card,shade,opacity) {
    const ctx=this.#ctx;
    const {width}=card;
    const {height}=cardSize;
    ctx.save();
    ctx.globalAlpha=opacity;
    ctx.translate(card.x,card.y);
    ctx.rotate(Math.atan2(card.ty,card.tx));
    ctx.fillStyle='#827b51';
    ctx.beginPath();ctx.roundRect(-width/2,-height/2+4,width,height,8);ctx.fill();
    ctx.fillStyle='#f8e7b4';
    ctx.beginPath();ctx.roundRect(-width/2,-height/2,width,height,8);ctx.fill();
    if (shade>0) {
      ctx.fillStyle='rgba(59,74,42,'+(shade*.24)+')';
      ctx.fill();
    }
    ctx.strokeStyle='#817a4e';
    ctx.lineWidth=1.5;
    ctx.stroke();
    ctx.restore();
  }
  #drawPreview(point,size) {
    const ctx=this.#ctx;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(point.x-size/2,point.y-size/2,size,size,6);
    ctx.strokeStyle='#425830';
    ctx.lineWidth=3.6;
    ctx.stroke();
    ctx.strokeStyle='#fff6b0';
    ctx.lineWidth=1.8;
    ctx.stroke();
    ctx.restore();
  }
  #drawFruit(fruit, pos, size, opacity, shade=0) {
    const ctx = this.#ctx;
    ctx.save();
    ctx.translate(pos.x,pos.y);
    if (this.#isPortrait) ctx.rotate(-pi/2);
    ctx.globalAlpha = opacity;
    ctx.fillStyle='#384a2134';
    ctx.beginPath();
    ctx.ellipse(1,size*.36,size*.40,size*.16,0,0,TAU);
    ctx.fill();
    const image=shade===1 && this.#shadedFruit[fruit.color];
    if (shade>0 && !image) ctx.filter='saturate('+(1-.14*shade)+') brightness('+(1-.24*shade)+')';
    paintImage(ctx,image || this.#fruit[fruit.color],0,0,size,size);
    ctx.restore();
  }
  #spark(pos,t) {
    const ctx = this.#ctx;
    ctx.save();
    ctx.globalAlpha = 1-t;
    ctx.fillStyle='#fff3a2';
    for (let i=0;i<6;i++) {
      const angle = i*TAU/6;
      ctx.beginPath();
      ctx.arc(pos.x+Math.cos(angle)*(14+t*15), pos.y+Math.sin(angle)*(14+t*15), 2.7, 0,TAU);
      ctx.fill();
    }
    ctx.restore();
  }
  #drawTruck(car, time, pending) {
    const ctx = this.#ctx;
    const point=pose(car,time), {size,arrive,turn}=point;
    ctx.save();
    ctx.globalAlpha = 1-arrive*.85;
    ctx.translate(point.x,point.y);
    ctx.rotate(turn);
    ctx.shadowColor='#171a1677';
    ctx.shadowBlur = pending ? 9 : 4;
    ctx.shadowOffsetY = 3;
    paintImage(ctx,this.#truck[car.color+car.capacity],0,0,size*.72,size);
    ctx.shadowBlur=0;
    ctx.shadowOffsetY=0;
    ctx.fillStyle='#483527';
    ctx.strokeStyle='#e1b47b';
    ctx.lineWidth=2;
    ctx.beginPath();
    ctx.roundRect(-12,size*.04-4,24,Math.ceil(car.capacity/2)*7+4,3);
    ctx.fill(); ctx.stroke();
    for (let i=0;i<car.load;i++) {
      if (pending?.has(i)) continue;
      paintImage(ctx,this.#fruit[car.color],(i%2-.5)*10,size*.07+Math.floor(i/2)*7,10,10);
    }
    ctx.restore();
    if (point.x > W-28) return;
    const label = car.load + '/' + car.capacity;
    ctx.save();
    if (this.#isPortrait) {
      ctx.translate(point.x-size*.57,point.y);
      ctx.rotate(-pi/2);
    } else ctx.translate(point.x,point.y-size*.58);
    ctx.fillStyle = car.load===car.capacity ? '#2d532a' : '#263c31';
    ctx.strokeStyle='#f4ecbd';
    ctx.beginPath(); ctx.roundRect(-18,-9,36,18,5); ctx.fill(); ctx.stroke();
    ctx.fillStyle='#fff8d5';
    ctx.font='13px Poetsen, sans-serif';
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(label,0,0);
    ctx.restore();
  }
}
