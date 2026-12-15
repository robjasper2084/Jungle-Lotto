export const raceStyle=`
#r-pad{--ink:#061523cf;--line:#afdcdf9a;--lime:#75fbe3;--inset:max(15px,env(safe-area-inset-left));--right:max(15px,env(safe-area-inset-right));--foot:max(17px,env(safe-area-inset-bottom));--orb:clamp(78px,13vmin,110px);--step:clamp(54px,8vmin,67px);--ring:clamp(112px,20vmin,158px);position:fixed;inset:0;pointer-events:none;z-index:30;color:#edffff;font:600 12px system-ui;user-select:none;-webkit-user-select:none}
#r-pad[hidden]{display:none}
#r-pad *{box-sizing:border-box}
#r-pad button,#r-ring{border:1px solid var(--line);background:var(--ink);color:inherit;box-shadow:0 3px 14px #05263529;touch-action:none;-webkit-tap-highlight-color:transparent;backdrop-filter:none}
#r-pad button{pointer-events:auto;position:absolute;border-radius:50%;width:var(--step);height:var(--step);min-width:0;display:grid;place-content:center;justify-items:center;font:650 10px system-ui;padding:0;gap:4px}
#r-pad button:disabled{opacity:.64}
#r-pad.free .helm-bar button.water-home{background:#ffdc95;color:#152028;border-color:#fff2d4;white-space:nowrap;touch-action:manipulation}
#r-pad.free .helm-bar button.water-home:active{background:#fff5dd}
#r-pad.free .helm-bar button.water-home:focus-visible{outline:3px solid white;outline-offset:2px}
#r-pad svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round}
#r-zone{position:absolute;bottom:var(--foot);left:var(--inset);width:min(40vw,420px);min-width:var(--ring);height:max(var(--ring),38vh);pointer-events:auto;touch-action:none}
#r-ring{position:absolute;bottom:0;left:min(2vw,30px);border-radius:50%;width:var(--ring);height:var(--ring);background:#0619297d;color:#d5fff8;display:grid;place-items:center}
#r-ring span{position:absolute;font:700 9px system-ui;letter-spacing:.08em}
#r-ring span:first-child{top:8%}#r-ring span:nth-child(2){bottom:8%}
#r-ring i{position:absolute;left:9%;right:9%;display:flex;justify-content:space-between;color:var(--lime);font:600 22px system-ui}
#r-ring b{border:1px solid var(--lime);background:#266f7aca;border-radius:50%;width:36%;height:36%;display:grid;place-items:center}
#r-pad #r-gas{width:var(--orb);height:var(--orb);right:var(--right);bottom:var(--foot);color:var(--lime);border-color:var(--lime);font-weight:800;letter-spacing:.07em}
#r-gas svg{width:29px;height:29px}
#r-pad #r-gas[aria-pressed=true]{color:#001e2b;background:var(--lime)}
#r-camera{bottom:calc(var(--foot) + var(--orb) + 8px);right:calc(var(--right) + var(--orb)*.49)}
#r-board{bottom:calc(var(--foot) + 4px);right:calc(var(--right) + var(--orb) + 9px)}
#r-dial{position:absolute;top:max(10px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);background:var(--ink);border:1px solid var(--line);border-radius:14px;padding:7px 12px;width:clamp(178px,26vw,278px);font-variant-numeric:tabular-nums;text-align:left}
#r-dial div{display:flex;align-items:center;justify-content:space-between;gap:8px}
#r-dial b{font-size:19px;font-weight:830}#r-dial small,#r-dial strong{font-size:10px;color:var(--lime);letter-spacing:.02em}
#r-dial i{display:block;height:3px;background:#b4edff3c;margin:5px 0}
#r-dial em{display:block;background:var(--lime);height:100%;transform-origin:left;transform:scaleX(0)}
#r-label{display:block;text-align:center;font-size:10px}
#r-pad.warn{--lime:#ffbe71}
#r-pad:not(.free) #r-board[aria-pressed=true]{color:var(--lime)}
.hydro2.racing header{background:none;display:block;padding:max(10px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) 0 max(10px,env(safe-area-inset-left))}
.hydro2.racing header>div,.hydro2.racing .controls,.hydro2.racing #banner,.hydro2.racing:not(.race-board) aside{display:none!important}
.hydro2.racing header nav{display:flex;gap:6px;pointer-events:none}
.hydro2.racing nav>*{pointer-events:auto;min-height:44px;font-size:12px}
.hydro2.racing nav #red{margin-left:auto}
.hydro2.racing #garage::backdrop{background:transparent;backdrop-filter:none}
.hydro2.race-board aside{z-index:32;top:92px;bottom:auto;max-height:calc(100dvh - 120px);left:50%;transform:translateX(-50%);overflow:auto;width:min(234px,37vw);background:#091929ed}
body.on-boat #boat-hud>*:not(.boat-buttons),body.on-boat [data-boat]{display:none!important}
body.on-boat #ridehud .speed-readout,body.on-boat #boat-exit{display:none!important}
#r-pad.free #r-dial{top:auto;bottom:var(--foot)}
@media(max-width:930px){
 .hydro2.racing nav #red,.hydro2.racing nav #reset,.hydro2.racing nav #shot,.hydro2.racing nav #next-session{display:none}
 .hydro2.racing nav #start{margin-left:auto;max-width:70px;padding:3px}
 .hydro2.racing nav #garage-open{width:55px;padding:3px}
 .hydro2.race-board nav :is(#shot,#red,#reset,#next-session):not([hidden]){display:block;position:absolute;top:64px;left:10px;margin:0;width:99px}
 .hydro2.race-board nav #red:not([hidden]){top:113px}
 .hydro2.race-board nav #reset:not([hidden]){top:64px;left:auto;right:10px;width:76px}
 .hydro2.race-board nav #next-session:not([hidden]){top:113px;left:auto;right:10px;width:80px}
}
@media(max-width:580px){
 #r-pad{--right:max(9px,env(safe-area-inset-right));--inset:max(7px,env(safe-area-inset-left))}
 #r-dial{width:calc(100vw - 159px);max-width:206px;padding:7px}
 #r-dial strong,#r-label{font-size:9px}
 #r-ring{left:0}
 .hydro2.race-board aside{top:171px;width:min(232px,75vw);max-height:calc(100dvh - 355px)}
 .hydro2.race-board nav :is(#shot,#reset):not([hidden]){top:82px}
 .hydro2.race-board nav :is(#red,#next-session):not([hidden]){top:127px}
 #r-pad.free #r-dial{bottom:calc(var(--foot) + var(--orb) + var(--step) + 18px)}
}
#r-pad .water-views{position:absolute;display:flex;top:max(12px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);padding:3px;border:1px solid var(--line);border-radius:14px;background:#061d29da;gap:2px}
#r-pad .water-views button{position:static;border:0;border-radius:10px;display:flex;align-items:center;width:auto;min-width:44px;height:44px;padding:0 12px;background:none;box-shadow:none;gap:5px;font-size:12px;touch-action:manipulation}
#r-pad .water-views button:hover{background:#649ba54a}
#r-pad .water-views button[aria-pressed=true]{background:var(--lime);color:#02232d}
#r-pad .water-views kbd{font:600 11px system-ui;opacity:.75}
@media(max-width:960px),(pointer:coarse){
 #r-pad .water-views kbd{display:none}
 #r-pad .water-views button{padding:0 7px;font-size:11px}
}
@media(max-width:800px){
 body.on-boat #r-pad .water-views{left:auto;right:var(--right);transform:none}
}
@media(max-width:580px){
 body.on-boat #r-pad .water-views{top:calc(62px + env(safe-area-inset-top));left:50%;right:auto;transform:translateX(-50%)}
 #r-pad .water-views button{padding:0 5px}
}
@media(max-width:580px) and (min-height:660px){
 body.on-boat #r-pad .water-views{top:calc(178px + env(safe-area-inset-top));left:var(--inset);transform:none;flex-direction:column}
 body.on-boat #r-pad .water-views button{width:65px}
}
/* Keep the camera row clear of the map and the two thumb controls. */
body.on-boat.belle-float #r-pad .water-views{top:var(--top-edge);left:50%;right:auto;transform:translateX(-50%)}
body.on-boat.belle-float #reference-hud .reference-readout{display:none}
@media(orientation:portrait){
 body.on-boat.belle-float #r-pad .water-views{top:calc(var(--top-edge) + 106px);right:var(--right-edge);left:auto;transform:none;flex-direction:column}
 body.on-boat.belle-float #r-pad .water-views button{width:65px}
}
@media(orientation:portrait) and (max-height:650px){
 body.on-boat.belle-float #r-pad .water-views{top:calc(var(--top-edge) + var(--radar) + 78px);left:50%;right:auto;transform:translateX(-50%);flex-direction:row}
 body.on-boat.belle-float #r-pad .water-views button{width:auto}
}
@media(max-width:580px) and (orientation:portrait){
 body.on-boat #r-pad.free .helm-bar,#river-pilot #r-pad.free .helm-bar{bottom:calc(var(--foot) + 149px)}
 #r-pad.free .helm-bar button{padding:0 7px}
}
@media(max-width:690px) and (orientation:landscape){
 body.on-boat.belle-float #r-pad .water-views{left:55%;flex-direction:row}
 body.on-boat.belle-float #r-pad .water-views button{padding:0 4px;font-size:10px;min-width:44px}
 body.on-boat.belle-float #r-pad.free #r-dial{bottom:var(--foot)}
}
`;
