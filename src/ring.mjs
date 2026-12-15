import { cardFor, orchardCards } from './orchard-layout.mjs';

export function makeBoard(level) {
  const rows=level.rings;
  return rows[0].map((_,sector)=>rows.flatMap((row,depth)=>row[sector]===null ? [] : [{
    id:'fruit-'+sector+'-'+depth, color:row[sector],
    ...(level.stacked ? {card:cardFor(sector,depth)} : {})
  }]));
}
export const occupiedCards = board => new Set(board.flat().map(fruit=>fruit.card));
export const cardCovered = (card,occupied) => orchardCards[card].blockers.some(id=>occupied.has(id));

export function exposedFruit(state) {
  if (!state.cardReadyAt) return fruit=>Boolean(fruit);
  const occupied=occupiedCards(state.board);
  return fruit=>Boolean(fruit && !cardCovered(fruit.card,occupied) &&
    state.time>=state.cardReadyAt[fruit.card]);
}

export function planCollection(column,car,available) {
  const fruit=column[0];
  if (!available(fruit) || fruit.color!==car.color || car.load===car.capacity) return null;
  const remaining=column.slice(1);
  return {
    fruit, remaining,
    moves:remaining.flatMap((item,index)=>item.card===fruit.card
      ? [{fruit:item,from:index+1,to:index}] : [])
  };
}
