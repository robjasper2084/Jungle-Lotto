import * as T from 'three';
import type {TrickPose} from './patrolMoves.ts';

const axisX=new T.Vector3(1,0,0),axisZ=new T.Vector3(0,0,1);
const delta=new T.Quaternion(),offset=new T.Vector3(),pivot=new T.Vector3(0,.85,0);

/** Rotate the complete Jetson airframe and seated pilot about a shared pivot. */
export function applyTrick(root:T.Object3D,state?:TrickPose,jetson=false){
 if(!jetson||!state||state.progress<=0||state.progress>=1)return;
 const t=state.progress,move=state.move;
 const roll=move==='left'||move==='right',direction=move==='left'||move==='back'?-1:1;
 const theta=2*Math.PI*t-Math.sin(2*Math.PI*t);
 delta.setFromAxisAngle(roll?axisZ:axisX,direction*theta);
 // Ease into the climb, arc around the travel axis and settle at the entry height.
 const rise=1-Math.cos(theta),side=roll?-.79*direction*Math.sin(theta):0;
 offset.copy(pivot).applyQuaternion(delta).negate().add(pivot);
 offset.x+=side;offset.y+=.74*rise;
 offset.applyQuaternion(root.quaternion);root.position.add(offset);
 root.quaternion.multiply(delta);
}
