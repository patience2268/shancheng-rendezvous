import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface FadingMesh { mesh:THREE.Mesh; minY:number; material:THREE.MeshStandardMaterial }

/** Batch compatible surfaces without losing sidedness, vertex tint or occlusion policy. */
export function batchStaticMeshes(root:THREE.Group):FadingMesh[] {
  root.updateMatrixWorld(true);
  const groups=new Map<string,THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>[]>();
  root.traverse(object=>{
    if(!(object instanceof THREE.Mesh)||!(object.material instanceof THREE.MeshStandardMaterial)||object.material.map)return;
    const mesh=object as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>,material=mesh.material;
    const bounds=new THREE.Box3().setFromObject(mesh),center=bounds.getCenter(new THREE.Vector3());
    const key=[Math.floor(bounds.min.y/5),Math.floor(center.x/12),Math.floor(center.z/12),
      mesh.userData.fadePolicy??'local',material.side,material.transparent,material.opacity,material.depthWrite,
      material.depthTest,material.roughness,material.metalness,material.flatShading,
      material.polygonOffset,material.polygonOffsetFactor,material.polygonOffsetUnits].join(':');
    if(!groups.has(key))groups.set(key,[]);groups.get(key)!.push(mesh);
  });
  const fading:FadingMesh[]=[];
  for(const group of groups.values()){
    const geometries=group.map(mesh=>{
      const geometry=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone();
      geometry.deleteAttribute('uv');geometry.applyMatrix4(mesh.matrixWorld);
      const tint=mesh.material.color,prior=mesh.material.vertexColors?geometry.getAttribute('color'):undefined;
      const colors=new Float32Array(geometry.getAttribute('position').count*3);
      for(let i=0;i<colors.length/3;i++){
        colors[i*3]=tint.r*(prior?.getX(i)??1);
        colors[i*3+1]=tint.g*(prior?.getY(i)??1);
        colors[i*3+2]=tint.b*(prior?.getZ(i)??1);
      }
      geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));return geometry;
    });
    const combined=mergeGeometries(geometries,false);geometries.forEach(g=>g.dispose());if(!combined)continue;
    const material=group[0].material.clone();material.color.set('#ffffff');material.vertexColors=true;
    const mesh=new THREE.Mesh(combined,material);mesh.userData.fadePolicy=group[0].userData.fadePolicy??'local';
    mesh.castShadow=true;mesh.receiveShadow=true;combined.computeBoundingBox();
    if(mesh.userData.fadePolicy!=='fixed')fading.push({mesh,minY:combined.boundingBox!.min.y,material});
    group.forEach(item=>{item.removeFromParent();item.geometry.dispose();});root.add(mesh);
  }
  return fading;
}
