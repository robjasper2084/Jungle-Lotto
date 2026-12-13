type Command={throttle:number;steer:number;brake:boolean};
export function createBoatPad(hooks:{allowed:()=>boolean;camera:()=>void;action:()=>void;mainMenu?:()=>void}):{
 read:(input:Command,active:boolean)=>Command;reset:()=>void;dispose:()=>void;d:HTMLElement;
 paint:(state:{speed:number;max:number;info:string;title:string;danger:boolean})=>void;
};
