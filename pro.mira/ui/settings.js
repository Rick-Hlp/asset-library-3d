(()=>{var u=window.space,S=12,A=performance.now(),k=[];function I(){let t=performance.now();S=Math.min(12,S+(t-A)/200),A=t}function C(){for(I();k.length&&S>=1;)S-=1,k.shift()();k.length&&setTimeout(C,120)}function R(){return new Promise(t=>{k.push(t),k.length===1&&C()})}var J=t=>new Promise(e=>setTimeout(e,t));async function f(t){for(let e=0;;e++){await R();try{return await t()}catch(r){let o=r&&r.code;if(o!=="rate_limited"&&o!=="busy"&&o!=="unavailable"||e>=6)throw r;S=0,await J(600*(e+1))}}}function B(t){return String(t).replace(/[&<>"]/g,e=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[e])}function E(t){try{u.ui.toast(t);return}catch{}let e=document.getElementById("toast");e||(e=document.createElement("div"),e.id="toast",document.body.appendChild(e)),e.textContent=t,e.className="show",clearTimeout(e._t),e._t=setTimeout(()=>{e.className=""},2200)}var D=`
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; background: var(--background, #fff); color: var(--foreground, #1a1c1f); font: 13px/1.45 var(--font-sans, system-ui, sans-serif); }
button, input, select { font: inherit; color: inherit; }
button { cursor: pointer; }
.btn { font-size: 12px; padding: 3px 9px; border-radius: 6px; border: 1px solid var(--border, #d0d0d0); background: var(--card, var(--background, #fff)); }
.btn:hover { border-color: var(--primary, #2a58c0); }
.btn.primary { background: var(--primary, #2a58c0); color: var(--primary-foreground, #fff); border-color: var(--primary, #2a58c0); }
.btn[aria-pressed="true"] { background: var(--primary, #2a58c0); color: var(--primary-foreground, #fff); border-color: var(--primary, #2a58c0); }
.muted { color: var(--muted-foreground, #6b6b6b); }
.app { display: flex; flex-direction: column; height: 100%; }
.head { padding: 10px 12px 6px; display: flex; flex-direction: column; gap: 6px; border-bottom: 1px solid var(--border, #e3e3e3); }
.head .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.head h1 { font-size: 14px; margin: 0; font-weight: 600; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.head input[type=search] { flex: 1; min-width: 120px; padding: 4px 8px; border-radius: 6px; border: 1px solid var(--border, #d0d0d0); background: var(--background, #fff); }
.head select { padding: 3px 4px; border-radius: 6px; border: 1px solid var(--border, #d0d0d0); background: var(--background, #fff); max-width: 140px; }
.status { font-size: 12px; }
.bar { height: 3px; border-radius: 2px; background: var(--border, #e3e3e3); overflow: hidden; }
.bar > i { display: block; height: 100%; width: 0; background: var(--primary, #2a58c0); transition: width .2s; }
.grid { flex: 1; overflow: auto; padding: 10px 12px 24px; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; align-content: start; grid-auto-rows: max-content; }
.card { border: 1px solid var(--border, #e3e3e3); border-radius: 8px; overflow: hidden; background: var(--card, var(--background, #fff)); display: flex; flex-direction: column; min-width: 0; }
.card.dim { opacity: .55; }
.card:hover { border-color: var(--primary, #2a58c0); }
.thumb { flex: none; aspect-ratio: 1 / 1; display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--foreground, #000) 5%, transparent); cursor: pointer; position: relative; }
.thumb img { width: 100%; height: 100%; object-fit: contain; }
.thumb .ext { font-size: 18px; font-weight: 600; letter-spacing: 1px; color: var(--muted-foreground, #888); }
.thumb .tag { position: absolute; left: 6px; top: 6px; font-size: 11px; padding: 0 5px; border-radius: 4px; background: var(--background, #fff); border: 1px solid var(--border, #ddd); }
.info { padding: 6px 8px 8px; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meta { font-size: 11.5px; color: var(--muted-foreground, #6b6b6b); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.acts { display: flex; gap: 4px; margin-top: 4px; }
.acts .btn { flex: 1; padding: 2px 4px; }
.empty { grid-column: 1 / -1; padding: 30px 10px; text-align: center; color: var(--muted-foreground, #6b6b6b); }
.more { grid-column: 1 / -1; height: 1px; }
#toast { position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%); background: var(--foreground, #222); color: var(--background, #fff); padding: 6px 12px; border-radius: 6px; opacity: 0; transition: opacity .2s; pointer-events: none; z-index: 50; }
#toast.show { opacity: .92; }
#pathbox { position: fixed; inset: 0; background: rgba(0,0,0,.35); display: flex; align-items: center; justify-content: center; z-index: 60; }
#pathbox[hidden] { display: none; }
#pathbox .pb-inner { background: var(--background, #fff); border: 1px solid var(--border, #ddd); border-radius: 8px; padding: 12px; width: min(520px, 92%); display: flex; flex-direction: column; gap: 8px; }
#pathbox textarea { width: 100%; height: 70px; font: 12px ui-monospace, monospace; }
.detail { position: fixed; inset: 0; z-index: 40; background: var(--background, #fff); display: flex; flex-direction: column; }
.detail[hidden] { display: none; }
`;var te=new TextEncoder,G=new TextDecoder,_=t=>new Promise(e=>setTimeout(e,t));function F(t){if(typeof Uint8Array.fromBase64=="function")return Uint8Array.fromBase64(t);let e=atob(t),r=new Uint8Array(e.length);for(let o=0;o<e.length;o++)r[o]=e.charCodeAt(o);return r}var K=0,X=()=>Date.now().toString(36)+"-"+(++K).toString(36)+Math.random().toString(36).slice(2,6),M=24,N=performance.now();async function Z(t){for(;;){let e=performance.now();if(M=Math.min(24,M+(e-N)*9/1e3),N=e,M>=t){M-=t;return}await _(Math.ceil((t-M)*1e3/9))}}var P=!0;async function j(t,e){if(P)try{return await Z(t.length+(e?1:0)),await f(()=>u.fn("pull",{keys:t,ack:e}))}catch(o){if(o&&o.code==="rate_limited")throw o;P=!1}e&&await f(()=>u.storage.set(e.key,e.value));let r={};for(let o of t)r[o]=await f(()=>u.storage.get(o));return r}var h=class extends Error{constructor(e,r){super(r),this.code=e}};async function $(t,e,r={}){let o=window.__ASSET_WEB__;if(o){if(t==="file"){let a=await fetch(o.base+"file?p="+encodeURIComponent(e.p));if(!a.ok)throw new h("error",await a.text()||"\u8BFB\u4E0D\u4E86\u8FD9\u4E2A\u6587\u4EF6");return{bytes:new Uint8Array(await a.arrayBuffer()),meta:{}}}try{return await o.post("api/op",{op:t,args:e||{}})}catch(a){throw new h(a.code||"error",a.message)}}let s=X(),c=r.timeout||12e3;await f(()=>u.storage.set("q."+s,{op:t,args:e||{},t:Date.now()}));let i=Date.now(),d=null,v=120,g=0;for(;;){let a=await j(["r."+s].concat(r.onProgress&&Date.now()-g>900?["p."+s]:[]));if(d=a["r."+s],d)break;let l=a["p."+s];if(l&&(g=Date.now(),r.onProgress&&r.onProgress(0,0,l.text)),Date.now()-i>c&&!l){if(await f(()=>u.storage.get("q."+s)))throw await f(()=>u.storage.remove("q."+s)).catch(()=>{}),new h("no_helper","\u672C\u673A\u52A9\u624B\u6CA1\u6709\u5E94\u7B54");if(Date.now()-i>c+(r.work||18e4))throw new h("timeout","\u672C\u673A\u52A9\u624B\u5904\u7406\u8D85\u65F6")}await _(v),v=Math.min(400,v+40)}if(!d.ok)throw f(()=>u.storage.remove("r."+s)).catch(()=>{}),new h(d.code||"error",d.err||"\u672C\u673A\u52A9\u624B\u51FA\u9519");let n;if(d.inline!=null)n=F(d.inline),f(()=>u.storage.remove("r."+s)).catch(()=>{});else{let a=d.n,l=d.w,m=new Array(a),p=0,b=0,w=0;for(;p<a;){let q=[];for(let x=p;x<Math.min(a,p+3);x++)q.push("c."+s+"."+x%l);let y=p-w>=6||p>w&&p>=a-3,U=await j(q,y?{key:"a."+s,value:p}:void 0);y&&(w=p);let z=!1;for(let x=p;x<Math.min(a,p+3);x++){let T=U["c."+s+"."+x%l];if(!T||T.i!==x)break;m[x]=T.d,p=x+1,z=!0}if(z)b=0,r.onProgress&&r.onProgress(Math.min(d.size,Math.round(d.size*p/a)),d.size);else{if(++b>300)throw new h("timeout","\u4F20\u8F93\u4E2D\u65AD");await _(Math.min(400,80+b*20))}}await f(()=>u.storage.set("a."+s,a)),n=F(m.join(""))}return d.bin?{bytes:n,meta:d.meta||{}}:JSON.parse(G.decode(n))}var L=`
.set { padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.set h2 { font-size: 14px; margin: 0; }
.set .tip { font-size: 12px; color: var(--muted-foreground, #6b6b6b); }
.set .rows { display: flex; flex-direction: column; gap: 6px; }
.set .fr { display: grid; grid-template-columns: auto 1fr 110px auto; gap: 6px; align-items: center; }
.set input[type=text], .set textarea { width: 100%; padding: 4px 7px; border-radius: 6px; border: 1px solid var(--border, #d0d0d0); background: var(--background, #fff); font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; }
.set textarea { height: 56px; resize: vertical; }
.set .bad { color: var(--destructive, #b93636); font-size: 11.5px; grid-column: 2 / -1; }
.set .foot { display: flex; gap: 6px; justify-content: flex-end; }
@media (max-width: 420px) { .set .fr { grid-template-columns: auto 1fr auto; } .set .fr .nm { display: none; } }
`;async function O(t){let e=await f(()=>u.storage.get("cfg"));return e&&Array.isArray(e.folders)?e:{folders:t&&t.folders||[],exclude:[],skipWords:[],thumbMaxMB:10,...t||{},fromDefaults:!0}}async function Q(t){let e={folders:t.folders.map(r=>({path:String(r.path||"").trim(),name:String(r.name||"").trim(),on:r.on!==!1})).filter(r=>r.path),exclude:(t.exclude||[]).map(r=>String(r).trim()).filter(Boolean),skipWords:(t.skipWords||[]).map(r=>String(r).trim()).filter(Boolean),thumbMaxMB:Math.max(1,Math.min(400,Number(t.thumbMaxMB)||10))};return await f(()=>u.storage.set("cfg",e)),e}var V=t=>/^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(t.trim());function W({mount:t,cfg:e,libs:r,onSave:o,onCancel:s}){let c=JSON.parse(JSON.stringify(e));c.folders.length||c.folders.push({path:"",name:"",on:!0}),t.innerHTML="";let i=document.createElement("div");i.className="set",t.appendChild(i);function d(){i.innerHTML=`
      <h2>\u7D20\u6750\u6587\u4EF6\u5939</h2>
      <div class="tip">\u6BCF\u884C\u4E00\u4E2A\u6587\u4EF6\u5939\u7684\u5B8C\u6574\u8DEF\u5F84\uFF08Windows \u5982 <code>E:\\\u7D20\u6750\\\u6A21\u578B</code>\uFF0CmacOS \u5982 <code>/Users/\u4F60/\u7D20\u6750</code>\uFF09\u3002\u5B50\u6587\u4EF6\u5939\u4E00\u8D77\u6536\u5F55\uFF1B\u91CD\u590D\u6587\u4EF6\u3001\u65E7\u7248\u672C\u3001\u751F\u6210\u7BA1\u7EBF\u7684\u4E2D\u95F4\u4EF6\u548C\u89E3\u7801\u526F\u672C\u4F1A\u81EA\u52A8\u85CF\u8D77\u6765\u3002\u53EA\u8BFB\uFF0C\u4E0D\u6539\u4EFB\u4F55\u6587\u4EF6\u3002</div>
      <div class="rows" id="rows"></div>
      <div><button type="button" class="btn" id="add">\uFF0B \u6DFB\u52A0\u6587\u4EF6\u5939</button></div>
      <h2>\u989D\u5916\u6392\u9664</h2>
      <div class="tip">\u8981\u8DF3\u8FC7\u7684\u5B50\u6587\u4EF6\u5939\uFF08\u76F8\u5BF9\u7D20\u6750\u6587\u4EF6\u5939\u7684\u8DEF\u5F84\uFF0C\u6216\u53EA\u5199\u540D\u5B57\uFF09\uFF0C\u9017\u53F7\u6216\u6362\u884C\u5206\u9694\u3002</div>
      <textarea id="ex" placeholder="\u4F8B\u5982\uFF1Aarchive, 06-\u5F85\u5408\u5165\u8D44\u4EA7/tripo-test"></textarea>
      <div class="tip">\u6587\u4EF6\u540D\u91CC\u542B\u8FD9\u4E9B\u5B57\u7684\u5F53\u4E2D\u95F4\u6587\u4EF6\u8DF3\u8FC7\uFF1A</div>
      <input type="text" id="sw" placeholder="\u4F8B\u5982\uFF1A_proxy, _lowpoly">
      <div class="tip">\u8D85\u8FC7\u591A\u5C11 MB \u7684\u6A21\u578B\u4E0D\u81EA\u52A8\u751F\u6210\u7F29\u7565\u56FE\uFF08\u6253\u5F00\u9884\u89C8\u4E0D\u53D7\u9650\uFF09\uFF1A<input type="text" id="mx" style="width:60px"> MB</div>
      <div class="foot">${s?'<button type="button" class="btn" id="cancel">\u53D6\u6D88</button>':""}<button type="button" class="btn primary" id="save">\u4FDD\u5B58\u5E76\u91CD\u65B0\u626B\u63CF</button></div>`;let g=i.querySelector("#rows");c.folders.forEach((n,a)=>{let l=(r||[]).find(y=>y.i===a&&y.path&&n.path&&y.path.replace(/[\\/]+$/,"")===n.path.trim().replace(/[\\/]+$/,"")),m=document.createElement("div");m.className="fr",m.innerHTML=`<input type="checkbox" title="\u6536\u5F55\u8FD9\u4E2A\u6587\u4EF6\u5939" ${n.on!==!1?"checked":""}>
        <input type="text" class="p" placeholder="\u6587\u4EF6\u5939\u5B8C\u6574\u8DEF\u5F84" value="${B(n.path||"")}">
        <input type="text" class="nm" placeholder="\u663E\u793A\u540D\uFF08\u53EF\u4E0D\u586B\uFF09" value="${B(n.name||"")}">
        <button type="button" class="btn" title="\u79FB\u9664">\u79FB\u9664</button>
        ${l&&l.err?`<div class="bad">${B(l.err)}</div>`:l?`<div class="tip" style="grid-column:2/-1">\u4E0A\u6B21\u6536\u5F55 ${l.n} \u4E2A\u6A21\u578B\u6587\u4EF6</div>`:""}`;let[p,b,w,q]=m.querySelectorAll("input, button");p.onchange=()=>{n.on=p.checked},b.oninput=()=>{n.path=b.value},w.oninput=()=>{n.name=w.value},q.onclick=()=>{c.folders.splice(a,1),d()},g.appendChild(m)}),i.querySelector("#ex").value=(c.exclude||[]).join(", "),i.querySelector("#sw").value=(c.skipWords||[]).join(", "),i.querySelector("#mx").value=c.thumbMaxMB||10,i.querySelector("#add").onclick=()=>{c.folders.push({path:"",name:"",on:!0}),d()},s&&(i.querySelector("#cancel").onclick=s),i.querySelector("#save").onclick=async()=>{c.exclude=i.querySelector("#ex").value.split(/[,，\n]/),c.skipWords=i.querySelector("#sw").value.split(/[,，\n]/),c.thumbMaxMB=i.querySelector("#mx").value;let n=c.folders.find(l=>l.path.trim()&&!V(l.path));if(n){v("\u300C"+n.path+"\u300D\u4E0D\u662F\u5B8C\u6574\u8DEF\u5F84");return}let a=await Q(c);o&&o(a)}}function v(g){let n=i.querySelector(".bad.top");n||(n=document.createElement("div"),n.className="bad top",i.querySelector(".foot").before(n)),n.textContent=g}d()}document.head.insertAdjacentHTML("beforeend","<style>"+D+L+"</style>");var H=document.createElement("div");document.body.appendChild(H);(async()=>{let t=null;try{t=(await $("ping",{},{timeout:4e3})).defaults}catch{}let e=await O(t);W({mount:H,cfg:e,libs:[],onSave:()=>E("\u5DF2\u4FDD\u5B58\uFF0C\u4E0B\u6B21\u6253\u5F00\u7D20\u6750\u5E93\u65F6\u6309\u65B0\u8BBE\u7F6E\u626B\u63CF")})})();})();
