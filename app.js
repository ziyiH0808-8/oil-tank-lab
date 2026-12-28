"use strict";

const methods = [
  {id:"trapezoid", label:"複合梯形法", short:"梯形法", color:"#506781", dash:[], marker:"circle"},
  {id:"simpson", label:"複合辛普森 1/3 法", short:"辛普森 1/3", color:"#865969", dash:[8,5], marker:"square"},
  {id:"gauss", label:"複合三點高斯求積法", short:"三點高斯", color:"#496b5e", dash:[8,4,2,4], marker:"diamond"}
];
const shapeNames = {flat:"平端",ellipse:"橢圓端",sphere:"半球端"};
const defaults = {R:1,L:3,n:9,level:25,shape:"flat",ellipse:0.5,preset:"default"};
// n 代表截面積求值次數：須為奇數且為 3 的倍數，才能公平比較三種方法。
const validCount = n => Number.isInteger(n) && n>=3 && n<=999 && n%6===3;
// 單側端蓋深度：平端為 0，半球端為 R，橢圓端則使用自訂值。
const endDepth = s => s.shape==="flat" ? 0 : s.shape==="sphere" ? s.R : s.ellipse;
// 水平截面積 A(z) = 直筒截面積 + 兩側端蓋截面積。
const areaAt = (s,z) => {
  const w2 = Math.max(0,z*(2*s.R-z));
  return 2*s.L*Math.sqrt(w2)+Math.PI*endDepth(s)/s.R*w2;
};
// 以幾何解析式計算目前油量與滿槽容量，作為數值誤差的比較基準。
function capacity(s){
  const {R,L,level}=s, er=endDepth(s), h=2*R*level/100, full=1000*Math.PI*R*R*(L+4*er/3);
  // 利用圓弓形對稱性；液位接近兩端時以級數減少浮點相減的精度損失。
  const x=level/50, shallow=Math.min(x,2-x), angle=2*Math.asin(Math.sqrt(shallow/2)), a2=angle*angle;
  const segment=angle<.025 ? angle*a2*(2/3+a2*(-2/15+a2*(4/315-2*a2/2835))) :
    angle-(1-shallow)*Math.sqrt(shallow*(2-shallow));
  const fraction=x>1 ? 1-segment/Math.PI : segment/Math.PI;
  const reference=level===100 ? full : 1000*Math.PI*(R*R*L*fraction+er*h*h*(1-h/(3*R)));
  return {h,full,reference,fill:100*reference/full};
}
// 三種複合積分法共用 n 次求值，分別建立取樣節點與有效積分權重。
function solve(s){
  const {n}=s;
  if(!validCount(n)) throw new RangeError("Invalid evaluation count");
  const {h,full,reference,fill}=capacity(s), step=h/(n-1), width=h/(n/3), root=Math.sqrt(3/5);
  const base=Array.from({length:n},(_,i)=> i===n-1?h:i*step);
  const factors=[-root,0,root], gaussWeights=[5,8,5];
  const rules=methods.map((method,j)=>{
    const rows=base.map((z,i)=>{
      let weight;
      // 梯形法係數：端點 1/2、內點 1；辛普森法係數：1、4、2、…、4、1，再乘對應步長因子。
      if(j===0) weight=step*((i===0||i===n-1)?0.5:1);
      if(j===1) weight=step/3*((i===0||i===n-1)?1:i%2?4:2);
      // 三點高斯法分成 n/3 段，每段使用三個內部高斯節點，並轉換節點與權重。
      if(j===2){
        const local=i%3;
        z=width*(Math.floor(i/3)+0.5+factors[local]/2);
        weight=width/18*gaussWeights[local];
      }
      // 截面積（m²）乘上有效權重（m）得到體積（m³），再換算為公升。
      const area=areaAt(s,z);
      return {z,area,weight,value:1000*area*weight};
    });
    // 加總各取樣點的體積貢獻；空槽的解析容量為 0，故相對誤差不定義。
    const volume=rows.reduce((sum,row)=>sum+row.value,0), absolute=Math.abs(volume-reference);
    return {method,rows,volume,absolute,relative:reference>0?100*absolute/reference:null};
  });
  return {h,full,reference,fill,rules};
}

// 在 Node.js 可獨立測試核心函式；瀏覽器則啟動互動介面。
if(typeof module!=="undefined") module.exports={capacity,solve,areaAt,endDepth,defaults,validCount,approximate,buildShell,clipOil};
if(typeof document!=="undefined") start();

function start(){
  const $=id=>document.getElementById(id), state={...defaults};
  const defaultMessage="求值次數可用 3、9、15、21……，三種方法共用次數。";
  let camera={yaw:36,pitch:23}, page="overview", result, selected=0, detailData, convergence, frame=0, drag=null;
  let shellCache={key:"",faces:[]};
  const fixed=(v,d=5)=>v.toFixed(d), percent=v=>v===null?"—":v.toExponential(4);
  const number=(v,d=2)=>new Intl.NumberFormat("zh-TW",{maximumFractionDigits:d,minimumFractionDigits:d}).format(v);
  const set=(id,value)=>{$(id).textContent=value;};
  const levelShortcuts=[25,50,75].map(level=>[level,$("quick-"+level)]);
  const updateShortcuts=()=>levelShortcuts.forEach(([level,button])=>{
    button.setAttribute("aria-pressed",String(state.level===level));
  });
  // 使用動畫影格排程更新目前頁面的圖形，避免滑桿拖曳時重複繪製。
  const queuePaint=()=>{
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      if(page==="overview") paintTank($("tank"),state,result,camera,shellCache);
      else if(page==="comparison") paintComparison($("comparison-chart"),convergence,state.n);
      else paintDetail($("detail-chart"),detailData,state);
    });
  };
  const setMessage=(msg,isError=false)=>{
    set("input-message",msg);
    $("input-message").classList.toggle("error",isError);
  };
  function sync(){
    $("radius").value=state.R;
    $("length").value=state.L;
    $("count").value=state.n;
    $("shape").value=state.shape;
    $("depth").value=endDepth(state);
    $("depth").disabled=state.shape!=="ellipse";
    $("case").value=state.preset;
    $("count-preset").value=[9,21,45,93].includes(state.n)?String(state.n):"";
    $("level").value=state.level;
    $("level-number").value=state.level;
    set("case-note",state.preset==="a1" ?
      "Tank A1｜平均外周長 9477.33 mm、板厚 8 mm、直筒長度 7.5 m。模型採 eᵣ = 0.052 m。" :
      state.preset==="default" ? "預設示範｜平端、內半徑 1 m、直筒長度 3 m。" :
      "自訂油罐｜L 為直筒長度，eᵣ 為每側端蓋的凸出深度。");
  }
  // 固定其他參數，只改變端蓋形狀，比較平端與橢圓端的容量及誤差。
  function updateShapeComparison(){
    const flat=state.shape==="flat"?result:solve({...state,shape:"flat"});
    const ellipse=state.shape==="ellipse"?result:solve({...state,shape:"ellipse"});
    set("shape-conditions","兩種形狀共用內半徑 "+number(state.R,3)+" m、直筒長 "+number(state.L,3)+" m、液位 "+number(state.level)+"%，每種方法各求值 "+state.n+" 次。");
    set("flat-volume",number(flat.reference)+" L");
    set("ellipse-volume",number(ellipse.reference)+" L");
    set("flat-fill","占平端滿槽容量 "+number(flat.fill)+"%");
    set("ellipse-fill","占橢圓端滿槽容量 "+number(ellipse.fill)+"%");
    set("shape-extra","+"+number(ellipse.reference-flat.reference)+" L");
    set("shape-head-depth","單側端蓋深度 "+number(state.ellipse,3)+" m");
    const readable=v=>v===null?"—":v>0&&v<.0001?v.toExponential(2):number(v,4);
    $("shape-results").innerHTML=methods.map((m,i)=>{
      const a=flat.rules[i], b=ellipse.rules[i];
      return `<tr><th scope="row"><span class="method-label" style="--series:${m.color}"><i class="dot"></i>${m.short}</span></th><td>${readable(a.absolute)}</td><td>${readable(a.relative)}</td><td>${readable(b.absolute)}</td><td>${readable(b.relative)}</td></tr>`;
    }).join("");
    const [a,b]=[flat.rules[1],ellipse.rules[1]];
    set("shape-insight",flat.reference===0?"空槽時兩種形狀的解析油量都是 0 L，相對誤差顯示為「—」。":
      "以辛普森 1/3 法為例，兩種形狀的絕對誤差都是約 "+readable(a.absolute)+" L。橢圓端的解析油量較大，相對誤差從 "+readable(a.relative)+"% 降到 "+readable(b.relative)+"%。");
  }
  // 參數改變後重新求解，並同步更新目前頁面的數據、表格與圖形。
  function refresh(){
    result=solve(state);
    if(page==="overview"){
      const {fill,reference,h,full,rules}=result;
      updateShortcuts();
      updateShapeComparison();
      const min=reference?Math.min(...rules.map(v=>v.relative)):null;
      const best=reference?rules.filter(r=>Math.abs(r.relative-min)<1e-10):[];
      set("liquid-stat",number(state.level)+"%");
      set("fill-stat",number(fill)+"%");
      set("exact-stat",number(reference)+" L");
      set("best-stat",best.length===1?best[0].method.short:best.length?"並列":"空槽");
      set("best-error",reference?percent(min)+"%":"解析容量 0 L");
      set("tank-heading","3D 油罐與液位｜"+shapeNames[state.shape]);
      set("tank-height","總高度 H = "+number(2*state.R,3)+" m");
      set("tank-status","h = "+number(h,3)+" m"+(state.level===100?"（已滿槽）":state.level===0?"（空槽）":""));
      set("result-caption","每種方法 "+state.n+" 次求值　｜　滿槽 "+number(full)+" L");
      set("result-note","梯形與辛普森使用 "+(state.n-1)+" 個等分及共用節點。三點高斯分成 "+state.n/3+" 個小區間，每段取 3 個內部點。");
      $("results").innerHTML=rules.map(r=>`<tr class="${best.length===1&&best[0]===r?"best":""}"><td><a class="method-label" style="--series:${r.method.color}" href="#${r.method.id}"><i class="dot"></i>${r.method.short}</a></td><td>${fixed(r.volume)}</td><td>${percent(r.absolute)}</td><td>${percent(r.relative)}</td></tr>`).join("");
      $("tank").setAttribute("aria-label",shapeNames[state.shape]+"油罐，總高度 "+number(2*state.R,3)+" 公尺，液位高度 "+number(h,3)+" 公尺，解析油量 "+number(reference)+" 公升");
    }else if(page==="comparison"){
      // 收斂分析僅改變求值次數，其餘幾何尺寸與液位保持不變。
      const counts=[...new Set([3,9,21,45,93,189,state.n])].sort((a,b)=>a-b);
      convergence=counts.map(n=>({n,rules:solve({...state,n}).rules}));
      set("comparison-context",shapeNames[state.shape]+"　｜　液位 "+number(state.level)+"%　｜　解析容量 "+number(result.reference)+" L　｜　目前 "+state.n+" 次求值");
      $("comparison-legend").innerHTML=methods.map(m=>legendItem(m.short,m.color,m.dash.length?"dashed":"solid")).join("");
      set("comparison-note",result.reference ? "雙對數座標。垂直虛線標出目前求值次數，各數值皆以解析容量為基準。" : "空槽容量為 0 L。調高液位後即可比較相對誤差。");
      $("convergence").innerHTML=convergence.map(({n,rules})=>`<tr class="${n===state.n?"current":""}"><td>${n}</td>${rules.map(r=>"<td>"+percent(r.relative)+"</td>").join("")}</tr>`).join("");
    }else{
      const rule=result.rules[selected], m=rule.method;
      detailData={rule,kind:selected,h:result.h};
      $("detail-banner").style.background=m.color;
      set("detail-heading",m.label);
      set("detail-context",shapeNames[state.shape]+"　｜　液位 "+number(state.level)+"%　｜　"+state.n+" 次求值");
      set("detail-volume",fixed(rule.volume)+" L");
      set("detail-absolute",percent(rule.absolute)+" L");
      set("detail-relative",rule.relative===null?"—":percent(rule.relative)+"%");
      set("detail-chart-title",result.h===0?"截面積與積分取樣點（空槽：所有節點皆位於 z = 0）":"截面積與積分取樣點");
      $("detail-legend").innerHTML=legendItem("模型截面積","#362f36")+legendItem("積分節點",m.color)+(result.h>0?
        legendItem(selected===2?"子區間邊界":selected===0?"分段梯形":"分段拋物線",m.color,selected===2?"dashed":"solid"):"");
      set("detail-note",result.h===0?"空槽時各取樣點的體積貢獻為 0 L。":[
        "相鄰節點以直線連接，淡色梯形的面積加總為估算容量。",
        "每三個相鄰節點形成一段二次曲線，淡色區域代表積分近似。",
        "圓圈標出第一個內部點。高斯求積避開 z = 0 的端點，該處的截面積曲線斜率呈奇異。"][selected]);
      $("nodes").innerHTML=rule.rows.map((r,i)=>`<tr><td>${i+1}</td><td>${fixed(r.z,6)}</td><td>${fixed(r.area,6)}</td><td>${r.weight.toExponential(6)}</td><td>${fixed(r.value,6)}</td></tr>`).join("");
      set("contribution","體積貢獻總和 = "+fixed(rule.volume)+" L");
    }
    queuePaint();
  }
  function route(){
    const target=location.hash.slice(1);
    page=["overview","comparison",...methods.map(m=>m.id)].includes(target)?target:"overview";
    selected=methods.findIndex(m=>m.id===page);
    $("overview").hidden=page!=="overview";
    $("comparison").hidden=page!=="comparison";
    $("detail").hidden=selected<0;
    document.querySelectorAll(".nav a").forEach(a=>{
      if(a.dataset.page===page)a.setAttribute("aria-current","page");
      else a.removeAttribute("aria-current");
    });
    refresh();
  }
  // 驗證使用者輸入；不合法時恢復原設定，避免異常參數進入數值運算。
  function field(id,apply,check,msg){
    $(id).addEventListener("change",event=>{
      const input=event.currentTarget,v=input.valueAsNumber;
      if(!Number.isFinite(v)||!check(v)){sync();setMessage(msg,true);return;}
      apply(v);sync();setMessage(defaultMessage);refresh();
    });
  }
  const dimension=(key,v)=>{state[key]=v;state.preset="custom";};
  const practical=v=>v>=.01&&v<=1000;
  field("radius",v=>dimension("R",v),practical,"內半徑請輸入 0.01 至 1000 m。");
  field("length",v=>dimension("L",v),practical,"直筒長度請輸入 0.01 至 1000 m。");
  field("depth",v=>dimension("ellipse",v),v=>v>0&&v<=1000,"橢圓端深度須大於 0 m，且不超過 1000 m。");
  field("count",v=>{state.n=v;},validCount,"請輸入 3 至 999 間的奇數，且須為 3 的倍數，例如 9、21 或 45。");
  field("level-number",v=>{state.level=v;},v=>v>=0&&v<=100,"液位請輸入 0 至 100%。");
  $("level").addEventListener("input",e=>{state.level=Number(e.target.value);$("level-number").value=state.level;refresh();});
  levelShortcuts.forEach(([level,button])=>button.addEventListener("click",()=>{
    state.level=level;
    $("level").value=level;
    $("level-number").value=level;
    setMessage(defaultMessage);
    refresh();
  }));
  $("shape").addEventListener("change",e=>{dimension("shape",e.target.value);sync();refresh();});
  $("count-preset").addEventListener("change",e=>{if(e.target.value){state.n=Number(e.target.value);sync();setMessage(defaultMessage);refresh();}});
  $("case").addEventListener("change",e=>{
    const p=e.target.value;
    if(p==="default") Object.assign(state,{R:1,L:3,shape:"flat",ellipse:.5});
    // Tank A1：由平均外周長換算外半徑後扣除板厚，並以 52 mm 作為等效端蓋深度。
    if(p==="a1") Object.assign(state,{R:(9477.33/(2*Math.PI)-8)/1000,L:7.5,shape:"ellipse",ellipse:.052});
    state.preset=p;sync();refresh();
  });
  $("parameters").addEventListener("submit",e=>e.preventDefault());
  function setView(yaw,pitch){
    camera={yaw,pitch};
    $("end-view").setAttribute("aria-pressed",String(pitch===0&&yaw===90));
    $("perspective").setAttribute("aria-pressed",String(pitch!==0||yaw!==90));
    queuePaint();
  }
  $("reset").addEventListener("click",()=>{Object.assign(state,defaults);setView(36,23);sync();setMessage(defaultMessage);refresh();});
  $("perspective").addEventListener("click",()=>setView(36,23));
  $("end-view").addEventListener("click",()=>setView(90,0));
  const tank=$("tank");
  tank.addEventListener("pointerdown",e=>{
    if(e.pointerType==="mouse"&&e.button!==0)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:camera.yaw,pitch:camera.pitch};
    tank.setPointerCapture(e.pointerId);
    tank.classList.add("dragging");
  });
  tank.addEventListener("pointermove",e=>{
    if(!drag||drag.id!==e.pointerId)return;
    setView(drag.yaw+(e.clientX-drag.x)*.55,Math.max(-78,Math.min(78,drag.pitch+(e.clientY-drag.y)*.35)));
  });
  for(const event of ["pointerup","pointercancel","lostpointercapture"]){
    tank.addEventListener(event,()=>{drag=null;tank.classList.remove("dragging");});
  }
  window.addEventListener("hashchange",route);
  new ResizeObserver(queuePaint).observe(document.querySelector(".shell"));
  sync();route();
}

function legendItem(name,color,dash="solid"){
  return `<span><i style="--series:${color};--dash:${dash}"></i>${name}</span>`;
}
function setupCanvas(canvas){
  const rect=canvas.getBoundingClientRect(), w=rect.width, h=rect.height;
  if(!w||!h)return null;
  const ratio=Math.min(window.devicePixelRatio||1,2), ctx=canvas.getContext("2d");
  canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
  ctx.setTransform(ratio,0,0,ratio,0,0);
  return {ctx,w,h};
}
function path(ctx,points){
  ctx.beginPath();
  points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
}
function polygon(ctx,points,fill,stroke){
  if(points.length<3)return;
  path(ctx,points);ctx.closePath();
  if(fill){ctx.fillStyle=fill;ctx.fill();}
  if(stroke){ctx.strokeStyle=stroke;ctx.stroke();}
}
function ring(x,r,R,n=48){
  return Array.from({length:n},(_,i)=>{
    const angle=2*Math.PI*i/n;
    return [x,r*Math.cos(angle),R+r*Math.sin(angle)];
  });
}
// 依直筒與端蓋曲面建立圓環網格，再連接相鄰圓環形成三維油罐面片。
function buildShell(s){
  const {R,L}=s, er=endDepth(s), profiles=[];
  if(er)for(let i=10;i>0;i--){const a=i*Math.PI/20;profiles.push([-er*Math.sin(a),R*Math.cos(a)]);}
  profiles.push([0,R],[L,R]);
  if(er)for(let i=1;i<=10;i++){const a=i*Math.PI/20;profiles.push([L+er*Math.sin(a),R*Math.cos(a)]);}
  const rings=profiles.map(([x,r])=>ring(x,r,R)), faces=[];
  for(let i=0;i<rings.length-1;i++){
    const a=rings[i],b=rings[i+1];
    for(let j=0;j<a.length;j++){const k=(j+1)%a.length;faces.push([a[j],a[k],b[k],b[j]]);}
  }
  if(!er){faces.push(rings[0],rings[1]);}
  return {faces,rings};
}
// 以水平液面 z = h 裁切面片，保留液面以下的部分並求出交點。
function clipOil(face,h){
  const out=[];
  face.forEach((b,i)=>{
    const a=face[(i+face.length-1)%face.length], insideA=a[2]<=h, insideB=b[2]<=h;
    if(insideA!==insideB){
      const t=(h-a[2])/(b[2]-a[2]);
      out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),h]);
    }
    if(insideB)out.push(b);
  });
  return out;
}
function paintTank(canvas,s,result,camera,cache){
  const view=setupCanvas(canvas);
  if(!view)return;
  const {ctx,w,h}=view,{R,L}=s, er=endDepth(s), level=result.h;
  ctx.fillStyle="#f7f1ed";ctx.fillRect(0,0,w,h);
  if(camera.yaw===90&&camera.pitch===0){paintEnd(ctx,w,h,R,level);return;}
  // 只有幾何尺寸改變時才重建網格；液位或視角改變可沿用已建立的模型。
  const key=[R,L,er].join(":");
  if(key!==cache.key)Object.assign(cache,buildShell(s),{key});
  const rad=Math.PI/180, a=camera.yaw*rad,b=camera.pitch*rad;
  const transform=([x,y,z])=>{
    const along=x-L/2, height=z-R, u=along*Math.cos(a)+y*Math.sin(a), q=along*Math.sin(a)-y*Math.cos(a);
    return [u,height*Math.cos(b)-q*Math.sin(b),q*Math.cos(b)+height*Math.sin(b)];
  };
  const bounds=cache.rings.flat().map(transform);
  const xmin=Math.min(...bounds.map(p=>p[0])),xmax=Math.max(...bounds.map(p=>p[0]));
  const ymin=Math.min(...bounds.map(p=>p[1])),ymax=Math.max(...bounds.map(p=>p[1]));
  const scale=Math.min(Math.max(20,w-95)/(xmax-xmin),(h-58)/(ymax-ymin));
  const project=pt=>{const [x,y,z]=transform(pt);return [w/2-13+scale*(x-(xmin+xmax)/2),h/2-scale*(y-(ymin+ymax)/2),z];};
  ctx.save();
  ctx.beginPath();ctx.ellipse(w*.49,h*.79,w*.30,h*.065,-.08,0,2*Math.PI);
  ctx.fillStyle="rgba(86,61,61,.075)";ctx.fill();ctx.restore();
  const piles=[];
  function add(points,fill,stroke=null){
    if(points.length<3)return;
    const p=points.map(project),depth=p.reduce((sum,v)=>sum+v[2],0)/p.length;
    piles.push({p,depth,fill,stroke});
  }
  for(const f of cache.faces){
    add(f,"rgba(101,129,146,.045)");
    if(level>0)add(clipOil(f,level),"rgba(177,109,81,.23)");
  }
  if(level>0&&level<2*R){
    const hw=Math.sqrt(level*(2*R-level)), offset=er*hw/R;
    const cap=Array.from({length:29},(_,i)=>i*Math.PI/28);
    const plane=er?[
      ...cap.map(t=>[-offset*Math.sin(t),hw*Math.cos(t),level]),
      ...cap.map(t=>[L+offset*Math.sin(t),-hw*Math.cos(t),level])
    ]:[[0,-hw,level],[L,-hw,level],[L,hw,level],[0,hw,level]];
    add(plane,"rgba(190,127,97,.83)","rgba(111,63,48,.67)");
  }
  piles.sort((a,b)=>a.depth-b.depth);
  piles.forEach(({p,fill,stroke})=>polygon(ctx,p,fill,stroke));
  ctx.strokeStyle="#506476";ctx.lineWidth=1.5;
  for(const x of [0,L]){const p=ring(x,R,R).map(project);path(ctx,p);ctx.closePath();ctx.stroke();}
  const profiles=cache.rings;
  ctx.strokeStyle="rgba(76,98,115,.65)";ctx.lineWidth=1;
  for(const j of [0,12,24,36]){path(ctx,profiles.map(r=>project(r[j])));ctx.stroke();}
  const rightEnd=project([L,0,R])[0]>=project([0,0,R])[0]?L:0;
  paintHeight(ctx,w-27,project([rightEnd,0,2*R]),project([rightEnd,0,0]),R);
}

function paintHeight(ctx,x,top,bottom,R){
  ctx.save();
  const color="#506781", low=bottom[1], high=top[1];
  ctx.lineWidth=1;
  ctx.strokeStyle="rgba(80,103,129,.47)";
  ctx.setLineDash([3,4]);
  path(ctx,[[top[0],high],[x,high]]);ctx.stroke();
  path(ctx,[[bottom[0],low],[x,low]]);ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle=color;
  path(ctx,[[x,high],[x,low]]);ctx.stroke();
  for(const y of [high,low]){path(ctx,[[x-4,y],[x+4,y]]);ctx.stroke();}
  ctx.translate(x+12,(low+high)/2);
  ctx.rotate(-Math.PI/2);
  ctx.fillStyle=color;
  ctx.textAlign="center";
  ctx.font="600 12px system-ui";
  const label=low-high>85?"H = "+(2*R).toFixed(3)+" m":"H";
  ctx.fillText(label,0,4);
  ctx.restore();
}
function paintEnd(ctx,w,h,R,depth){
  const r=Math.min(w*.30,h*.37),cx=w*.47,cy=h*.49,levelY=cy+r-r*depth/R;
  ctx.save();
  ctx.beginPath();ctx.arc(cx,cy,r,0,2*Math.PI);ctx.clip();
  ctx.fillStyle="#e5ebed";ctx.fillRect(cx-r,cy-r,2*r,2*r);
  ctx.fillStyle="#bd886e";ctx.fillRect(cx-r,levelY,2*r,cy+r-levelY);
  if(depth>0&&depth<2*R){
    ctx.strokeStyle="#77503f";ctx.lineWidth=2;path(ctx,[[cx-r,levelY],[cx+r,levelY]]);ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();ctx.arc(cx,cy,r,0,2*Math.PI);ctx.strokeStyle="#506476";ctx.lineWidth=2;ctx.stroke();
  if(depth>0){
    const x=cx-r-13;
    ctx.strokeStyle="#805141";ctx.setLineDash([4,4]);path(ctx,[[x,cy+r],[x,levelY]]);ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle="#805141";ctx.font="600 13px system-ui";ctx.fillText("h",x-12,(cy+r+levelY)/2);
  }
  paintHeight(ctx,cx+r+16,[cx,cy-r],[cx,cy+r],R);
}
function marker(ctx,x,y,shape,color,r=4){
  ctx.fillStyle=color;ctx.beginPath();
  if(shape==="square")ctx.rect(x-r,y-r,2*r,2*r);
  else if(shape==="diamond"){ctx.moveTo(x,y-r*1.3);ctx.lineTo(x+r*1.2,y);ctx.lineTo(x,y+r*1.3);ctx.lineTo(x-r*1.2,y);ctx.closePath();}
  else ctx.arc(x,y,r,0,2*Math.PI);
  ctx.fill();
}
function scales({ctx,w,h},xTicks,yTicks,labels){
  const p={l:Math.min(64,w*.19),r:w-16,t:15,b:h-48}, pw=p.r-p.l, ph=p.b-p.t;
  ctx.fillStyle="#fbf8f4";ctx.fillRect(0,0,w,h);
  ctx.font="12px system-ui";ctx.lineWidth=1;
  xTicks.forEach(([n,label])=>{
    const x=p.l+n*pw;
    ctx.strokeStyle="#e6dcda";path(ctx,[[x,p.t],[x,p.b]]);ctx.stroke();
    ctx.fillStyle="#625762";ctx.textAlign="center";ctx.fillText(label,x,p.b+18);
  });
  yTicks.forEach(([n,label])=>{
    const y=p.b-n*ph;
    ctx.strokeStyle="#e6dcda";path(ctx,[[p.l,y],[p.r,y]]);ctx.stroke();
    ctx.fillStyle="#625762";ctx.textAlign="right";ctx.fillText(label,p.l-7,y+4);
  });
  ctx.strokeStyle="#9b8d93";path(ctx,[[p.l,p.t],[p.l,p.b],[p.r,p.b]]);ctx.stroke();
  ctx.fillStyle="#625762";ctx.textAlign="center";ctx.fillText(labels.x,(p.l+p.r)/2,h-7);
  ctx.save();ctx.translate(13,(p.b+p.t)/2);ctx.rotate(-Math.PI/2);ctx.fillText(labels.y,0,0);ctx.restore();
  return {p,point:(x,y)=>[p.l+x*pw,p.b-y*ph]};
}
// 梯形法以直線連接節點；辛普森 1/3 法每三個節點建立一段二次插值曲線。
function approximate(rows,kind){
  if(kind===0)return rows.map(v=>[v.z,v.area]);
  const all=[];
  for(let i=0;i<rows.length-2;i+=2){
    const [a,b,c]=rows.slice(i,i+3);
    for(let j=0;j<=12;j++){
      const u=j/12;
      const value=2*(u-.5)*(u-1)*a.area-4*u*(u-1)*b.area+2*u*(u-.5)*c.area;
      all.push([a.z+(c.z-a.z)*u,value]);
    }
  }
  return all;
}
function paintDetail(canvas,data,s){
  if(!data)return;
  const layout=setupCanvas(canvas);
  if(!layout)return;
  const {ctx}=layout,{rule,kind,h}=data, limit=h||.05*s.R;
  const original=Array.from({length:181},(_,i)=>[i*limit/180,areaAt(s,i*limit/180)]);
  const approx=h&&kind<2?approximate(rule.rows,kind):[];
  const peak=Math.max(...original.map(p=>p[1]),...approx.map(p=>p[1]))*1.12||1;
  const ticks=Array.from({length:5},(_,i)=>i/4);
  const fmt=v=>Number(v.toPrecision(3)).toString();
  const {p,point}=scales(layout,ticks.map(t=>[t,fmt(t*limit)]),ticks.map(t=>[t,fmt(t*peak)]),{x:"距離罐底 z（m）",y:"水平截面積（m²）"});
  const pick=([x,y])=>point(x/limit,y/peak),m=rule.method;
  ctx.save();ctx.beginPath();ctx.rect(p.l,p.t,p.r-p.l,p.b-p.t);ctx.clip();
  if(approx.length){
    const points=approx.map(pick);
    polygon(ctx,[pick([0,0]),...points,pick([h,0])],m.color+"32");
    ctx.strokeStyle=m.color+"78";ctx.lineWidth=1;
    const stride=kind===0?1:2;
    for(let i=0;i<rule.rows.length;i+=stride){
      const {z,area}=rule.rows[i];path(ctx,[pick([z,0]),pick([z,area])]);ctx.stroke();
    }
    ctx.strokeStyle=m.color;ctx.lineWidth=2;path(ctx,points);ctx.stroke();
  }
  // 高斯求積圖標示各子區間邊界，不另繪分段插值近似曲線。
  if(h&&kind===2){
    const panels=s.n/3;ctx.strokeStyle="#9a9593";ctx.setLineDash([4,4]);ctx.lineWidth=1;
    for(let i=0;i<=panels;i++){const x=i*h/panels;path(ctx,[pick([x,0]),pick([x,peak])]);ctx.stroke();}
    ctx.setLineDash([]);
  }
  ctx.strokeStyle="#362f36";ctx.lineWidth=2;path(ctx,original.map(pick));ctx.stroke();
  rule.rows.forEach(({z,area})=>marker(ctx,...pick([z,area]),m.marker,m.color,s.n>90?2.2:3.5));
  if(h&&kind===2){
    const first=rule.rows[0], [x,y]=pick([first.z,first.area]);
    ctx.beginPath();ctx.arc(x,y,8,0,Math.PI*2);ctx.strokeStyle="#805141";ctx.lineWidth=2;ctx.stroke();
  }
  ctx.restore();
}
function paintComparison(canvas,data,current){
  const layout=setupCanvas(canvas);
  if(!layout||!data)return;
  // 雙對數座標只能表示正數誤差；空槽時不計算相對誤差。
  const {ctx,w,h}=layout, values=data.flatMap(row=>row.rules.map(r=>r.relative)).filter(v=>v>0);
  if(!values.length){
    ctx.fillStyle="#fbf8f4";ctx.fillRect(0,0,w,h);ctx.fillStyle="#625762";ctx.textAlign="center";
    ctx.font="15px system-ui";ctx.fillText("空槽時相對誤差無法定義。",w/2,h/2);return;
  }
  // 將求值次數與相對誤差轉為 log10 座標，呈現三種方法的收斂趨勢。
  const lx=Math.log10, xMin=lx(data[0].n), xMax=lx(data.at(-1).n);
  const yMin=Math.floor(lx(Math.min(...values))),yMax=Math.ceil(lx(Math.max(...values)));
  const x=v=>(lx(v)-xMin)/(xMax-xMin);
  const y=v=>(lx(v)-yMin)/(yMax-yMin||1);
  const yTicks=Array.from({length:yMax-yMin+1},(_,i)=>[(i)/(yMax-yMin||1),"10^"+(yMin+i)]);
  const xTicks=data.filter(row=>row.n!==current||[3,9,21,45,93,189].includes(row.n)).map(row=>[x(row.n),String(row.n)]);
  const {p,point}=scales(layout,xTicks,yTicks,{x:"截面積求值次數",y:"容量相對誤差（%）"});
  const selected=point(x(current),0)[0];
  ctx.strokeStyle="#9a7581";ctx.lineWidth=1.2;ctx.setLineDash([3,4]);path(ctx,[[selected,p.t],[selected,p.b]]);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle="#805141";ctx.textAlign=selected>p.r-32?"right":"left";ctx.fillText("目前",selected+(selected>p.r-32?-4:4),p.b-7);
  methods.forEach((m,i)=>{
    const points=data.filter(row=>row.rules[i].relative>0).map(row=>point(x(row.n),y(row.rules[i].relative)));
    if(!points.length)return;
    ctx.strokeStyle=m.color;ctx.lineWidth=2.2;ctx.setLineDash(m.dash);path(ctx,points);ctx.stroke();ctx.setLineDash([]);
    points.forEach(([px,py])=>marker(ctx,px,py,m.marker,m.color,4));
  });
}
