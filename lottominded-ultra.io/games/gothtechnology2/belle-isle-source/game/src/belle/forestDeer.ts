// Hand-picked glades inside mapped flatwoods, just off the paths.
// Keep approaches and the full roaming area clear of trunks and water.
export const forestClearings=[
 {id:'woods',x:2863,z:334,area:'17884436-0',name:'Northern flatwoods',description:'Look for a buck and doe grazing between the trees.',
  deer:[{x:-1.65,z:.7,scale:1.04,yaw:.34,buck:true},{x:1.55,z:-.55,scale:.94,yaw:2.82}]},
 {id:'nashua',x:2343,z:774,area:'17884436-3',name:'Nashua Trail',description:'Watch a doe and her spotted fawn from the edge of the clearing.',
  deer:[{x:1.25,z:.65,scale:.98,yaw:2.78},{x:-1.15,z:-.65,scale:.65,yaw:.36}]},
 {id:'shadownook',x:2274,z:407,area:'17884436-2',name:'Shadownook Trail',description:'Spot a doe and a buck in the trees off the trail.',
  deer:[{x:-1.3,z:-.65,scale:.92,yaw:2.88},{x:1.7,z:.6,scale:1.06,yaw:2.64,buck:true}]},
 {id:'woodside',x:3249,z:313,area:'17884436-1',name:'Woodside Drive',description:'Look for a spotted fawn foraging beside a doe in the eastern flatwoods.',
  deer:[{x:1.12,z:-.55,scale:.71,yaw:3.62},{x:-1.4,z:.88,scale:.96,yaw:.57}]}
] as const;
export type ForestClearing=typeof forestClearings[number];
