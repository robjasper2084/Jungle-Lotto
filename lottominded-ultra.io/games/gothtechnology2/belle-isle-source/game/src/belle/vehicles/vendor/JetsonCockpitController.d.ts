import type * as T from 'three';
export function computeControlTransforms(input:Record<string,number>,previous:Record<string,number>):{state:Record<string,number>;transforms:Record<string,unknown>};
export class JetsonCockpitController {
 constructor(three:typeof T,scene:T.Object3D,options?:Record<string,unknown>);
 state:Record<string,number>;
 visualRpm:number;
 setTheme(theme:Record<string,string>):void;
 _texture:T.CanvasTexture;
 _applyControls(transforms:Record<string,unknown>):void;
 update(input:Record<string,number>,dt:number):unknown;
 context:CanvasRenderingContext2D|null;
 dispose():void;
}
