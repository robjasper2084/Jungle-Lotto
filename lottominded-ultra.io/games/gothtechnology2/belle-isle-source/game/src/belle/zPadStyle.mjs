export const css=`
#seabreacher-review.touch-ui[open]{
 --aqua:#83ffdf;--ink:#061829cc;--edge:#c8faff75;
 --xs:max(15px,env(safe-area-inset-left));--rs:max(15px,env(safe-area-inset-right));
 --ys:max(15px,env(safe-area-inset-bottom));--top:max(14px,env(safe-area-inset-top));
 --pad:clamp(112px,19vmin,158px);--big:clamp(82px,13vmin,112px);--sub:clamp(60px,9vmin,76px);
 position:fixed!important;inset:0!important;width:100%!important;height:100%!important;max-height:none!important;max-width:none!important;
 margin:0!important;border-radius:0!important;border:none!important;background:transparent!important;padding:0!important;box-shadow:none!important;
 overflow:hidden!important;backdrop-filter:none!important;color:white;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;
}
#seabreacher-review.touch-ui::backdrop{background:none!important;backdrop-filter:none!important;filter:none!important}
#z-hud{position:absolute;inset:0;touch-action:none;font:600 13px/1.2 system-ui;color:white;font-variant-numeric:tabular-nums}
#z-hud *{box-sizing:border-box}
#z-hud button,#z-hud .tag{
 background:var(--ink);color:#f4fdff;box-shadow:0 2px 10px #00192726;border:1px solid var(--edge);
 font:650 13px system-ui;touch-action:none;cursor:pointer;box-sizing:border-box
}
#z-hud button:focus-visible{outline:3px solid white;outline-offset:3px}
#z-hud button:active,#z-hud button[aria-pressed=true]{background:#85ffe8;color:#052130}
#z-hud button:disabled{opacity:.55}
#z-hud svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
#z-quick{position:absolute;top:var(--top);left:var(--xs);display:flex;align-items:center;gap:10px}
#pad-menu,#pad-rescue{min-height:46px;min-width:46px;padding:0 13px;display:flex;align-items:center;gap:7px;border-radius:18px}
#z-hud #pad-rescue{position:absolute;top:var(--top);right:var(--rs);color:#ffd0a6;border-color:#ffc398b5}
#z-power{display:flex;align-items:center;gap:8px;padding:4px 10px;border-radius:12px}
#z-power svg{width:19px;color:var(--aqua)}
#z-power[data-fast=true]{visibility:hidden}
#z-speed{position:absolute;top:var(--top);left:50%;transform:translateX(-50%);border-radius:16px;width:clamp(162px,25vw,239px);padding:8px 13px;color:white}
#z-speed div{display:flex;align-items:center;gap:7px}
#z-speed b{font-size:20px;line-height:1.05}
#z-speed strong{font-size:10px;letter-spacing:.12em;color:var(--aqua);margin-left:auto}
#z-speed em{font:500 11px system-ui;color:#d1e3ee}
#z-speed span{height:4px;background:#b1dbeb51;border-radius:4px;display:block;margin:6px 0 1px;overflow:hidden}
#z-speed span i{height:100%;display:block;background:var(--aqua);transform-origin:left;transform:scaleX(0)}
#z-speed.warn{--aqua:#ffba75;border-color:var(--aqua)}
#z-depth{position:absolute;top:calc(var(--top) + 65px);right:var(--rs);height:min(32vh,270px);width:41px;border-radius:13px;background:#0520398c;text-align:center;font-size:11px;display:grid;grid-template-rows:17px 1fr 17px;align-items:center}
#z-depth div{position:relative;height:100%;margin-left:9px;width:21px;border-right:2px solid #b6deeead;background:repeating-linear-gradient(0deg,#d4f5ff91 0px 1px,transparent 1px 8.33%)}
#z-depth output{position:absolute;right:0;transform:translateY(-50%);color:#092338;background:var(--aqua);padding:5px 11px 5px 8px;border-radius:9px 0 0 9px;font-size:15px;font-weight:800;white-space:nowrap;clip-path:polygon(0 0,85% 0,100% 50%,85% 100%,0 100%)}
#z-zone{position:absolute;bottom:0;left:0;width:min(47%,420px);height:min(58%,385px);touch-action:none}
#z-ring{position:absolute;bottom:calc(var(--ys) + 3vh);left:calc(var(--xs) + 2.6vw);width:var(--pad);height:var(--pad);border-radius:50%;background:radial-gradient(#0d233955,#071a30a6);border:1px solid #cefaff95;box-shadow:inset 0 0 0 6px #6dd6df18;pointer-events:none;display:grid;place-items:center}
#z-ring span{position:absolute;font:750 10px system-ui;letter-spacing:.12em;color:#e0fbff}
#z-ring span:first-child{top:8%}#z-ring span:nth-child(2){bottom:8%}
#z-ring b{width:39%;height:39%;border-radius:50%;border:2px solid #98efddea;background:#47c5b869;display:grid;place-items:center;box-shadow:0 0 18px #7affe046}
#z-ring:before,#z-ring:after{content:'';position:absolute;top:48%;width:6px;height:6px;border-bottom:2px solid var(--aqua);border-left:2px solid var(--aqua);left:11%;transform:rotate(45deg)}
#z-ring:after{left:auto;right:11%;transform:rotate(225deg)}
#z-hud .orb{display:flex;flex-direction:column;justify-content:center;align-items:center;gap:2px;position:absolute;border-radius:50%;width:var(--sub);height:var(--sub);font-size:11px;padding:0}
#z-hud #z-thrust{right:calc(var(--rs) + 2vw);bottom:calc(var(--ys) + 2vh);width:var(--big);height:var(--big);border:2px solid var(--aqua);font-weight:800;letter-spacing:.07em;box-shadow:inset 0 0 0 5px #99ffdc26}
#z-thrust svg{width:32px;height:32px}
#z-context{right:calc(var(--rs) + 2vw + var(--big) + 11px);bottom:calc(var(--ys) + 2vh + 5px)}
#z-camera{right:calc(var(--rs) + 2vw + var(--big)*.76);bottom:calc(var(--ys) + 2vh + var(--big)*.91)}
#z-toast{position:absolute;top:calc(var(--top) + 58px);left:50%;transform:translateX(-50%);padding:8px 14px;border-radius:12px;max-width:60vw;width:max-content;text-align:center;color:#fff;font-size:12px;pointer-events:none}
#z-toast:empty{display:none}
#z-tools{position:absolute;top:calc(var(--top) + 55px);left:var(--xs);max-height:calc(100% - var(--top) - var(--ys) - 65px);width:min(635px,calc(100% - var(--xs) - var(--rs)));overflow:auto;overscroll-behavior:contain;border:1px solid var(--edge);background:#071a29f8;padding:14px;border-radius:16px;box-sizing:border-box;z-index:2}
#z-tools nav{margin-bottom:12px;display:flex;gap:6px;flex-wrap:wrap}
#z-tools p{color:#bfe3ed;line-height:1.5;margin:0 0 12px}
#z-tools[hidden]{display:none!important}
#seabreacher-review.menu-open #z-hud>:not(#z-quick,#pad-rescue){visibility:hidden}
@media(max-width:820px){
 #pad-menu span,#pad-rescue span{display:none}
 #z-power{padding:4px 6px;gap:4px}
}
@media(max-width:560px){
 #z-power{position:absolute;top:54px;left:0}
 #z-hud #z-thrust{right:var(--rs)}
 #z-context{right:calc(var(--rs) + var(--big) + 6px)}
 #z-camera{right:calc(var(--rs) + var(--big)*.68)}
 #z-toast{top:108px}
}
@media(max-height:470px){
 #z-depth{height:calc(100% - 212px);top:77px}
 #z-quick{gap:6px}
}
@media(max-width:370px){#z-context{bottom:calc(var(--ys) + 54px);right:calc(var(--rs) + 80px)}#z-camera{bottom:calc(var(--ys) + 123px)}}
`;
