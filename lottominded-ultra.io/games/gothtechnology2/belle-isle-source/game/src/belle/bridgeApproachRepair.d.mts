type Bridge={a:readonly number[];b:readonly number[];length:number;width:number};
export function approachMesh(bridge:Bridge,start:number,end:number,height:(x:number,z:number,referenceY?:number)=>number):{vertices:number[];uv:number[];indices:number[];topVertexCount:number;topIndexCount:number};
