import * as T from 'three';

// The hydraulic Cadillac has a continuous painted shell. Flex only the sheet
// between the hinges, quarter panels and lock. Its tail lamps stay on the body.
function redDeck(body:T.Object3D){
  const skin=body.getObjectByName('Cadillac_Body')?.children.find((o):o is T.Mesh=>
    o instanceof T.Mesh&&o.material.name==='Cadillac_WinePaint');
  if(!skin)return;
  const source=skin.geometry;
  const rest=source.getAttribute('position');
  const indices:number[]=[],weights:number[]=[];
  for(let i=0;i<rest.count;i++){
    const x=Math.abs(rest.getX(i)),y=rest.getY(i),z=-rest.getZ(i);
    if(y<.79||z<1.81||x>.70)continue;
    const across=1-T.MathUtils.smoothstep(x,.24,.70);
    const hinge=T.MathUtils.smoothstep(z,1.81,2.63);
    const lip=1-.84*T.MathUtils.smoothstep(z,2.82,3.01);
    const weight=across*hinge*lip*T.MathUtils.smoothstep(y,.79,.89);
    if(weight>0){indices.push(i);weights.push(weight);}
  }
  if(!indices.length)return;
  // Give the active car its own positions. Keep the parked car, chooser,
  // and other players on their unmodified GLB, with no shader variant.
  const geometry=new T.BufferGeometry().copy(source);
  const points=geometry.getAttribute('position') as T.BufferAttribute;
  points.setUsage(T.DynamicDrawUsage);
  const first=indices[0],count=indices[indices.length-1]-first+1;
  geometry.computeBoundingSphere();geometry.boundingSphere!.radius+=.015;
  geometry.boundingBox?.expandByScalar(.015);
  skin.geometry=geometry;
  return {
    apply(offset:number){
      for(let j=0;j<indices.length;j++){
        const i=indices[j];
        points.setY(i,rest.getY(i)+weights[j]*offset);
      }
      points.clearUpdateRanges();points.addUpdateRange(first*3,count*3);points.needsUpdate=true;
    },
    dispose(){skin.geometry=source;geometry.dispose();}
  };
}

/** Bass energy drives a visible pressure pulse and a faster plate flutter.
 * Keep both below the display's Nyquist rate at 30 fps. Audio follows the
 * actual sub waveform. Neither effect moves the vehicle or its wheel hubs. */
export class CadillacBass {
  private deck?:ReturnType<typeof redDeck>;
  private phase=0;
  private level=0;
  private readonly plateZ:number;
  private readonly plateTilt:number;
  lid=0;
  cone=0;
  constructor(private readonly shell?:T.Object3D,private readonly plate?:T.Object3D){
    this.plateZ=plate?.position.z??0;
    this.plateTilt=plate?.rotation.x??0;
  }
  update(input:number,dt:number,open:number){
    const bass=Number.isFinite(input)?T.MathUtils.clamp(input,0,1):0;
    if(!bass&&!this.level)return false;
    const attack=Math.max(0,bass-this.level);
    this.level=bass;
    const step=Number.isFinite(dt)?T.MathUtils.clamp(dt,0,.067):0;
    this.phase=bass?(this.phase+step*(8.6+1.8*bass)*Math.PI*2)%(Math.PI*40):0;
    const pressure=bass*Math.sin(this.phase)+.45*attack;
    const load=1-.82*open;
    const pulse=T.MathUtils.clamp(pressure,-1,1);
    this.cone=pulse;
    this.lid=load*(.0065*pulse+.003*bass);
    if(this.shell){
      this.deck??=redDeck(this.shell);
      this.deck?.apply(.012*pulse);
    }
    if(this.plate){
      // The top screws hold, the lower edge lifts off the plate bracket.
      const chatter=load*bass*Math.sin(1.35*this.phase+.5);
      this.plate.position.z=this.plateZ-.0025*(load*bass+chatter);
      this.plate.rotation.x=this.plateTilt+.034*chatter;
    }
    return true;
  }
  dispose(){this.deck?.dispose();this.deck=undefined;}
}
