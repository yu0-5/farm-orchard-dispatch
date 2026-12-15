export const boardSize = { width: 750, height: 500 };
export const cardSize = { width: 94, height: 64, columns: 3, rows: 2 };

const start = -.68;
const sweep = -2*Math.PI+1.36;
const radiusX = 177, radiusY = 112;
const samples = [{ angle:start, distance:0 }];
const pointOnArc = angle => ({
  x:348+radiusX*Math.cos(angle), y:249+radiusY*Math.sin(angle)
});

for (let i=1;i<=240;i++) {
  const last=samples.at(-1), angle=start+sweep*i/240;
  const a=pointOnArc(last.angle), b=pointOnArc(angle);
  samples.push({ angle,distance:last.distance+Math.hypot(b.x-a.x,b.y-a.y) });
}
function angleAt(fraction) {
  if (fraction<=0) return start;
  if (fraction>=1) return start+sweep;
  const distance=fraction*samples.at(-1).distance;
  const index=samples.findIndex(sample=>sample.distance>=distance);
  const a=samples[index-1], b=samples[index];
  return a.angle+(b.angle-a.angle)*(distance-a.distance)/(b.distance-a.distance);
}
function interpolate(a,b,t) {
  return { x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t };
}
function ramp(progress, end, side) {
  const outside={ x:boardSize.width+9,y:end.y+side*11 };
  const near={ x:end.x+68,y:outside.y };
  return interpolate(interpolate(outside,near,progress),interpolate(near,end,progress),progress);
}
export function route(progress) {
  if (progress<.1) return ramp(Math.max(0,progress/.1),pointOnArc(start),-1);
  if (progress>.9) return ramp(Math.max(0,(1-progress)/.1),pointOnArc(start+sweep),1);
  return pointOnArc(angleAt((progress-.1)/.8));
}
export function roadside(fraction) {
  const angle=angleAt(fraction);
  const position=pointOnArc(angle);
  const x=Math.cos(angle)/radiusX, y=Math.sin(angle)/radiusY;
  const length=Math.hypot(x,y);
  return {...position,nx:x/length,ny:y/length,tx:-y/length,ty:x/length};
}
export function offset(point, normal, tangent=0) {
  return { x:point.x+point.nx*normal+point.tx*tangent,
           y:point.y+point.ny*normal+point.ty*tangent };
}

const radialOffsets=[24,18,20,24,26,24,22,18,25];
const sideOffsets=[-28,29,-27,32,-25,-27,32,-29,24];
const groups=radialOffsets.length;
const bases=radialOffsets.map((_,index)=>({
  ...roadside((index+.5)/groups),width:index===4 ? 120 : cardSize.width
}));
const front=bases.map((base,index)=>{
  const spacing=index===3 ? .01 : index===5 ? -.01 : 0;
  const point=roadside((index+.5)/groups+spacing);
  return { ...base,...point,...offset(point,58),id:index,blockers:[] };
});
const back=bases.map((base,index)=>{
  const card={ ...base,...offset(base,58+radialOffsets[index],sideOffsets[index]),id:groups+index };
  return { ...card,blockers:front.filter(other=>overlaps(card,other)).map(other=>other.id) };
});
function overlaps(a,b) {
  const radius=(card,x,y)=>Math.abs(card.tx*x+card.ty*y)*card.width/2+
    Math.abs(card.nx*x+card.ny*y)*cardSize.height/2;
  return [[a.nx,a.ny],[a.tx,a.ty],[b.nx,b.ny],[b.tx,b.ty]].every(([x,y])=>
    Math.abs((a.x-b.x)*x+(a.y-b.y)*y)<radius(a,x,y)+radius(b,x,y)-2);
}
export const orchardCards=[...front,...back];
export const orchardSectorCount=groups*cardSize.columns;
export function cardFor(sector,depth) {
  return Math.floor(sector/cardSize.columns)+Math.floor(depth/cardSize.rows)*groups;
}
