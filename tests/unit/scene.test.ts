import { describe,expect,it } from 'vitest';
import * as THREE from 'three';
import { LEVELS } from '../../src/data/map';
import type { Vec3 } from '../../src/domain/types';
import { batchStaticMeshes } from '../../src/scene/batch';
import { roadEdges } from '../../src/scene/road-edges';
import { CameraMotion,cameraPath } from '../../src/scene/camera-motion';
import { boxCollider,sphereInside,sweepCamera } from '../../src/scene/collision';

describe('road rendering after batching',()=>{
  it('retains two-sided kerbs, layer tints and opaque boundaries beside fading buildings',()=>{
    const root=new THREE.Group();
    roadEdges(LEVELS[3]).forEach(mesh=>root.add(mesh));
    root.add(new THREE.Mesh(new THREE.BoxGeometry(2,3,2),new THREE.MeshStandardMaterial({color:'#b6c4b6'})));
    const fading=batchStaticMeshes(root),boundaries=root.children.filter(o=>o.userData.fadePolicy==='fixed') as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>[];
    expect(boundaries).toHaveLength(2);expect(fading).toHaveLength(1);
    for(const mesh of boundaries){
      expect(mesh.material.side).toBe(THREE.DoubleSide);expect(mesh.material.depthTest).toBe(true);
      expect(mesh.material.transparent).toBe(false);expect(mesh.material.depthWrite).toBe(true);
      expect(fading.some(entry=>entry.mesh===mesh)).toBe(false);
    }
    const colors=boundaries[0].geometry.getAttribute('color'),unique=new Set<string>();
    for(let i=0;i<colors.count;i++)unique.add([colors.getX(i),colors.getY(i),colors.getZ(i)].join(','));
    expect(unique.size).toBeGreaterThan(5);
  });
});

describe('camera movement',()=>{
  it('finds a swept route around a wall and never cuts its corners at a slow frame rate',()=>{
    const solids=[boxCollider({id:'wall',min:[-1,-3,-8],max:[1,8,8]})];
    const start:Vec3=[-7,2,0],end:Vec3=[7,2,0],path=cameraPath(start,end,solids);
    expect(path.length).toBeGreaterThan(2);expect(path.at(-1)).toEqual(end);
    const motion=new CameraMotion(path,[0,1,0],.8,solids);let previous=start,done=false;
    for(let i=0;i<50&&!done;i++){
      const frame=motion.sample(.085,[0,1,0]);
      expect(solids.some(s=>sphereInside(frame.position,s))).toBe(false);
      expect(sweepCamera(previous,frame.position,solids).fraction).toBe(1);
      previous=frame.position;done=frame.done;
    }
    expect(done).toBe(true);expect(previous).toEqual(end);
  });
  it('uses the short orbit across the angle wrap and eases both position and target',()=>{
    const start:Vec3=[Math.sin(179*Math.PI/180)*10,3,Math.cos(179*Math.PI/180)*10];
    const end:Vec3=[Math.sin(-179*Math.PI/180)*10,3,Math.cos(-179*Math.PI/180)*10];
    const path=cameraPath(start,end,[],[0,0,0]);
    expect(path.every(p=>p[2]<-9)).toBe(true);
    const motion=new CameraMotion([[-10,3,0],[10,3,0]],[0,1,0],1);
    expect(motion.sample(0,[0,5,0]).position).toEqual([-10,3,0]);
    const middle=motion.sample(.5,[0,5,0]);expect(middle.position[0]).toBeCloseTo(0);expect(middle.target[1]).toBeCloseTo(3);
    expect(motion.sample(.5,[0,5,0])).toEqual({position:[10,3,0],target:[0,5,0],done:true});
  });
});
