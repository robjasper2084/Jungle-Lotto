const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
// Shared by offline authoring and runtime decoding. The authoring simplifier
// preserves these gradients, so it cannot stretch one long triangle across a
// neck or knee merely because the neutral skin happens to be nearly flat.
export function deerBodyWeights(x,y,z){
 const weights=new Float32Array(11),neck=smooth(.88,1.20,y)*smooth(.13,.37,x);
 const head=Math.max(smooth(1.29,1.43,y)*smooth(.36,.50,x),smooth(.50,.60,x)*smooth(1.24,1.31,y));
 weights[0]=1-neck;weights[1]=neck*(1-head);weights[2]=neck*head;
 if(y<.93&&Math.abs(x)>.24){
  const front=x>0,hip=(z<0?3:7)+(front?2:0),leg=(1-smooth(.65,.91,y))*smooth(.24,.34,Math.abs(x));
  const lower=1-smooth(.27,.39,y);
  weights[0]*=1-leg;weights[1]*=1-leg;weights[2]*=1-leg;
  weights[hip]=leg*(1-lower);weights[hip+1]=leg*lower;
 }
 return weights;
}
