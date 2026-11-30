import * as THREE from 'three';
import type { Vec3 } from '../domain/types';
import { sphereInside, sweepCamera, wrapAngle, type CameraSolid } from './collision';

const distance=(a:Vec3,b:Vec3)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const clear=(a:Vec3,b:Vec3,solids:CameraSolid[])=>sweepCamera(a,b,solids).fraction===1&&!solids.some(s=>sphereInside(b,s));

/** Find a swept, collision-free route; the bounded grid is only needed behind obstacles. */
export function cameraPath(start:Vec3,end:Vec3,solids:CameraSolid[],orbit?:Vec3):Vec3[] {
  if(orbit){
    const a=new THREE.Vector3(...start).sub(new THREE.Vector3(...orbit)),b=new THREE.Vector3(...end).sub(new THREE.Vector3(...orbit));
    const yaw=Math.atan2(a.x,a.z),turn=wrapAngle(Math.atan2(b.x,b.z)-yaw),path:Vec3[]=[start];
    const pitchA=Math.asin(a.y/a.length()),pitchB=Math.asin(b.y/b.length());
    for(let i=1;i<=24;i++){
      const t=i/24,r=THREE.MathUtils.lerp(a.length(),b.length(),t),p=THREE.MathUtils.lerp(pitchA,pitchB,t),y=yaw+turn*t;
      path.push(i===24?end:[orbit[0]+Math.sin(y)*Math.cos(p)*r,orbit[1]+Math.sin(p)*r,orbit[2]+Math.cos(y)*Math.cos(p)*r]);
    }
    if(path.slice(1).every((p,i)=>clear(path[i],p,solids)))return path;
  }
  if(clear(start,end,solids))return[start,end];
  // A* uses lazy collision checks. Every edge, including the final shortcut, is swept.
  const step=2,min=start.map((v,i)=>Math.min(v,end[i])-(i===1?4:20));
  const max=start.map((v,i)=>Math.max(v,end[i])+(i===1?8:20));
  type Node={p:Vec3;key:string;g:number;f:number;parent?:Node};
  const heap:Node[]=[],costs=new Map<string,number>();
  const push=(node:Node)=>{
    heap.push(node);let i=heap.length-1;
    while(i){const parent=(i-1)>>1;if(heap[parent].f<=node.f)break;heap[i]=heap[parent];i=parent;}heap[i]=node;
  };
  const pop=()=>{
    const first=heap[0],last=heap.pop()!;if(heap.length){let i=0;while(i*2+1<heap.length){let child=i*2+1;if(child+1<heap.length&&heap[child+1].f<heap[child].f)child++;if(heap[child].f>=last.f)break;heap[i]=heap[child];i=child;}heap[i]=last;}return first;
  };
  const directions:Vec3[]=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1],[1,0,1],[1,0,-1],[-1,0,1],[-1,0,-1]];
  push({p:start,key:'0,0,0',g:0,f:distance(start,end)});costs.set('0,0,0',0);
  for(let count=0;heap.length&&count<18000;count++){
    const node=pop();if(node.g!==costs.get(node.key))continue;
    if(clear(node.p,end,solids)){
      const path:Vec3[]=[end];let cursor:Node|undefined=node;
      while(cursor){path.unshift(cursor.p);cursor=cursor.parent;}
      // Remove unnecessary grid corners while retaining a verified sweep for every span.
      const result:Vec3[]=[path[0]];let i=0;
      while(i<path.length-1){let j=path.length-1;while(j>i+1&&!clear(path[i],path[j],solids))j--;result.push(path[j]);i=j;}return result;
    }
    for(const d of directions){
      const p=node.p.map((v,i)=>v+d[i]*step) as Vec3;
      if(p.some((v,i)=>v<min[i]||v>max[i]))continue;
      const key=p.map((v,i)=>Math.round((v-start[i])/step)).join(','),g=node.g+Math.hypot(...d)*step;
      if(g>=(costs.get(key)??Infinity)||!clear(node.p,p,solids))continue;
      costs.set(key,g);push({p,key,g,f:g+distance(p,end)*1.05,parent:node});
    }
  }
  // Keep the current safe camera if no route exists, rather than crossing geometry.
  return[start];
}

export class CameraMotion {
  private elapsed=0;
  private segment=0;
  private lengths:number[];
  private length:number;
  private previous:Vec3;
  constructor(readonly path:Vec3[],private fromTarget:Vec3,private duration:number,private solids:CameraSolid[]=[]){
    this.lengths=path.slice(1).map((p,i)=>distance(path[i],p));this.length=this.lengths.reduce((a,b)=>a+b,0);
    this.previous=path[0];
  }
  sample(dt:number,target:Vec3):{position:Vec3;target:Vec3;done:boolean} {
    this.elapsed=Math.min(this.duration,this.elapsed+Math.max(0,dt));
    const t=this.elapsed/this.duration,ease=t*t*t*(t*(t*6-15)+10);
    let remaining=this.length*ease,index=0;
    while(index<this.lengths.length-1&&remaining>this.lengths[index])remaining-=this.lengths[index++];
    const a=this.path[index],b=this.path[Math.min(index+1,this.path.length-1)],mix=this.lengths[index]?Math.min(1,remaining/this.lengths[index]):0;
    let position=a.map((v,i)=>THREE.MathUtils.lerp(v,b[i],mix)) as Vec3;
    // Keep necessary corners on slow frames; safely skip points on an unobstructed orbit.
    if(index>this.segment&&!clear(this.previous,position,this.solids)){
      index=this.segment;position=this.path[Math.min(index+1,this.path.length-1)];this.segment++;
    }else this.segment=index;
    this.previous=position;
    return{position,
      target:this.fromTarget.map((v,i)=>THREE.MathUtils.lerp(v,target[i],ease)) as Vec3,done:t>=1&&index>=this.lengths.length-1};
  }
}
