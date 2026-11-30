/** Evaluated only by Detroit River materials on maps with a bridge. */
export const macArthurLampReflection=`
 // Reflect the two rows of MacArthur lamps across the water plane. At each
 // fragment only the closest pole on either rail can contribute.
 if(fountainNight>.005&&bridgeLength>0.){
  vec2 sight=riverWorld.xz-cameraPosition.xz;
  vec2 relative=riverWorld.xz-bridgeAxis.xy;
  vec2 sideAxis=vec2(bridgeAxis.w,-bridgeAxis.z);
  float along=dot(relative,bridgeAxis.zw),crossBank=dot(relative,sideAxis);
  if(along>-240.&&along<bridgeLength+240.&&abs(crossBank)<350.){
   float range=max(length(sight),.01);
   vec2 direction=sight/range;
   float crossView=dot(direction,sideAxis);
   float eyeAcross=dot(cameraPosition.xz-bridgeAxis.xy,sideAxis);
   if(abs(crossView)>.045)for(int row=0;row<2;row++){
    float rail=row==0?-11.9:11.9;
    float crossing=(rail-eyeAcross)/crossView;
    if(crossing<=range||crossing>1200.)continue;
    float station=dot(cameraPosition.xz+direction*crossing-bridgeAxis.xy,bridgeAxis.zw);
    float pole=clamp(floor(station/35.+.5)*35.,0.,floor((bridgeLength-.001)/35.)*35.);
    float acrossLamp=(station-pole)*crossView;
    float lampHeight=13.1+4.*sin(3.14159*pole/bridgeLength);
    float eyeHeight=max(cameraPosition.y-riverWorld.y,.35);
    float hit=crossing*eyeHeight/(eyeHeight+lampHeight);
    float crossWidth=min(1.0+crossing*.002,abs(crossView)*12.);
    float sweep=acrossLamp/(crossWidth+.01);
    float tail=(range-hit)/max(1.1,hit*.23);
    float streak=exp(-2.*sweep*sweep-1.6*tail*tail);
    float phase=dot(riverWorld.xz,vec2(.45,4.1))+riverTime*1.7+r1.x*2.;
    float glint=.31+.32*(.5+.5*cos(phase))+.37*clamp((r1.y+r2.x)*.5+.5,0.,1.);
    totalEmissiveRadiance+=vec3(.83,.53,.24)*fountainNight*streak*glint*.46;
   }
  }
 }
`;
