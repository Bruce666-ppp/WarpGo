import { getBodies } from '../data/catalog.ts';
import { distance } from '../engines/geometry.ts';
import type { Body,Vec } from '../types.ts';

type Positioned = Body & {position:Vec};
type Node = { body:Positioned; axis:0|1|2; left?:Node; right?:Node };
let count = -1;
let index:Node|undefined;

function subtree(entries:Positioned[],depth=0):Node|undefined {
  if (!entries.length) return undefined;
  const axis=(depth%3) as Node['axis'];
  entries.sort((a,b)=>a.position[axis]-b.position[axis]);
  const median=Math.floor(entries.length/2);
  return {axis,body:entries[median],left:subtree(entries.slice(0,median),depth+1),right:subtree(entries.slice(median+1),depth+1)};
}

export function bodiesInRadius(origin:Vec,radius:number) {
  const bodies=getBodies();
  if (count!==bodies.length) {
    index=subtree(bodies.filter((body):body is Positioned=>body.position!==null));
    count=bodies.length;
  }
  const result:Positioned[]=[];
  function visit(node?:Node) {
    if (!node) return;
    if (distance(node.body.position,origin)<radius) result.push(node.body);
    const delta=node.body.position[node.axis]-origin[node.axis];
    if (delta>=-radius) visit(node.left);
    if (delta<=radius) visit(node.right);
  }
  visit(index);
  return result;
}
