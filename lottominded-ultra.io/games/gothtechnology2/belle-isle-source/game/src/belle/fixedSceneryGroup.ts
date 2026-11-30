import {Group, Matrix4} from 'three';

/** A finished hierarchy of fixed scenery. LOD visibility, instance colors and
 * materials may change freely. Keep animated transforms outside this group. */
export class FixedSceneryGroup extends Group {
 private readonly lastRenderedWorld=new Matrix4();
 private current=false;

 override updateMatrixWorld(force?:boolean){
  // Three's scene root propagates force even when it only recomposed identity.
  // Compare the actual result so moved or reparented scenery still follows it.
  super.updateWorldMatrix(false,false,force);
  if(this.current&&this.lastRenderedWorld.equals(this.matrixWorld))return;
  for(const child of this.children)child.updateMatrixWorld(true);
  this.lastRenderedWorld.copy(this.matrixWorld);
  this.current=true;
 }

 override updateWorldMatrix(parents:boolean,children:boolean,force?:boolean){
  // Explicit world queries and staging can update a subtree between draws.
  this.current=false;
  super.updateWorldMatrix(parents,children,force);
 }

 constructor(){
  super();
  this.addEventListener('childadded',()=>{this.current=false;});
 }
}
