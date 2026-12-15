import { orchardSectorCount,cardSize } from './orchard-layout.mjs';

export const palette = {
  red: { name: '红', fruit: '草莓', ink: '#bb3f39' },
  green: { name: '绿', fruit: '青苹果', ink: '#417827' },
  yellow: { name: '黄', fruit: '金果', ink: '#956211' },
  blue: { name: '蓝', fruit: '蓝莓', ink: '#235fc6' },
  purple: { name: '紫', fruit: '葡萄', ink: '#723eaa' },
  orange: { name: '橙', fruit: '橙子', ink: '#a94c13' }
};
export const vehicleTypes = {
  4: { name: '小型', length: 2, sprite: 2, trackSize: 49 },
  6: { name: '中型', length: 3, sprite: 3, trackSize: 58 },
  8: { name: '大型', length: 4, sprite: 4, trackSize: 68 }
};
const truck = (id, color, capacity, x, y, dir) =>
  ({ id, color, capacity, x, y, dir, length: vehicleTypes[capacity].length });
const doubled = row => row.flatMap(color => [color,color]);
const { red: r, green: g, yellow: y, blue: b, purple: p, orange: o } =
  Object.fromEntries(Object.keys(palette).map(color => [color, color]));
const fruitCode = { r,g,y,b,p,o };
function trays(front, back) {
  return [front,back].flatMap(layer=>Array.from({length:cardSize.rows},(_,row)=>
    Array.from({length:orchardSectorCount},(_,sector)=>{
      const tray=Math.floor(sector/cardSize.columns);
      const cell=sector%cardSize.columns+row*cardSize.columns;
      return fruitCode[layer[tray]?.[cell]] ?? null;
    })
  ));
}

export const fruitCount = level => level.rings.flat().filter(Boolean).length;
export const levels = [
  {
    id:'first', name:'第一次发车', width:6, height:2, slots:5, stacked:true, tutorial:true,
    rings:trays(
      [null,null,'yy-','rr-','rr-','bbb','b--'],
      [null,null,null,null,'yy-']
    ),
    trucks:[
      truck('first-red',r,4,0,0,'left'),
      truck('first-yellow',y,4,2,0,'left'),
      truck('first-blue',b,4,4,1,'right')
    ]
  },
  {
    id: 'grove', name: '果园初航', width: 12, height: 3, slots: 5,
    rings: [
      doubled([r,r,g,g,y,y,b,b]),
      doubled([g,b,g,b,y,r,y,r]),
      doubled([b,y,r,g,b,y,r,g])
    ],
    trucks: [
      truck('red1',r,4,0,0,'left'), truck('green1',g,8,2,0,'left'),
      truck('yellow1',y,6,9,0,'right'), truck('blue1',b,6,6,0,'right'),
      truck('red2',r,8,0,2,'left'), truck('blue2',b,6,4,2,'left'),
      truck('green2',g,4,7,2,'right'), truck('yellow2',y,6,9,2,'right')
    ]
  },
  {
    id:'stacked', name:'叠层果园', width:9, height:5, slots:5, stacked:true,
    rings:trays(
      ['rrrggg','rrrggg','gggppp','yyybbb','yyybbb','bbbooo','oooppp','ppprrr','ooorrr'],
      ['gggyyy',null,'bbbrrr',null,'yyyrrr',null,'pppooo']
    ),
    trucks:[
      truck('red-2',r,4,0,0,'left'), truck('red-4',r,8,2,0,'left'), truck('red-3',r,6,6,0,'right'),
      truck('green-2',g,4,0,1,'left'), truck('green-4',g,8,2,1,'left'),
      truck('yellow-3a',y,6,0,2,'left'), truck('yellow-3b',y,6,3,2,'left'),
      truck('blue-3a',b,6,6,1,'right'), truck('blue-3b',b,6,6,2,'right'),
      truck('purple-2',p,4,0,3,'left'), truck('purple-4',p,8,2,3,'left'),
      truck('orange-3a',o,6,0,4,'left'), truck('orange-3b',o,6,3,4,'left')
    ]
  },
  {
    id: 'traffic', name: '车位考验', width: 12, height: 5, slots: 5,
    rings: [
      [g,g,g,g,r,g,g,y,g,g],
      [p,b,o,r,g,y,p,b,o,r],
      [y,g,p,b,o,r,y,p,b,o]
    ].map(doubled),
    trucks: [
      truck('purple1',p,4,0,0,'left'), truck('blue1',b,4,0,1,'left'),
      truck('orange1',o,4,0,2,'left'), truck('purple2',p,4,0,3,'left'),
      truck('blue2',b,4,0,4,'left'), truck('green1',g,8,3,0,'left'),
      truck('green2',g,6,3,1,'up'), truck('green3',g,6,6,2,'down'),
      truck('red1',r,4,10,0,'right'), truck('orange2',o,4,10,1,'right'),
      truck('yellow1',y,4,10,2,'right'), truck('red2',r,4,10,3,'right'),
      truck('yellow2',y,4,10,4,'right')
    ]
  }
];

export function validateLevel(level) {
  if (!level.rings.length || !level.rings[0].length ||
      level.rings.some(row => row.length !== level.rings[0].length)) {
    throw new Error('果圈深度配置无效');
  }
  if (level.stacked && (level.rings.length!==cardSize.rows*2 || level.rings[0].length!==orchardSectorCount)) {
    throw new Error('叠层果畦与轨道接触点不匹配');
  }
  const balance = new Map();
  if (!fruitCount(level)) throw new Error('关卡中必须有果蔬');
  for (const color of level.rings.flat()) {
    if (color === null) continue;
    if (!palette[color]) throw new Error('未知果蔬颜色');
    balance.set(color, (balance.get(color) ?? 0) + 1);
  }
  const ids = new Set();
  for (const car of level.trucks) {
    if (!palette[car.color] || ids.has(car.id) || vehicleTypes[car.capacity]?.length !== car.length) {
      throw new Error('非法车队配置');
    }
    ids.add(car.id);
    balance.set(car.color, (balance.get(car.color) ?? 0) - car.capacity);
  }
  if ([...balance.values()].some(Boolean)) throw new Error('逐色运力不配平');
}
