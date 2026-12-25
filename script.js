"use strict";
// 单一数据源：history 中只存已经完成的更新，动画不会写入中间值。
const $ = id => document.getElementById(id);
const blue="#5056eb", purple="#993fda", teal="#058c87";
const rates=[.05,.5,.8,1,1.1];
let eta=.1, historyW=[4], speed=1, playing=false, moving=false;
let frame=0, progress=0, previous=null, experiments=[];
const current=()=>historyW[historyW.length-1];
const loss=w=>w*w;
const gradient=w=>2*w;
const update=(w,e)=>w-e*gradient(w);
const fmt=x=>x===0?"0":Math.abs(x)<.0001||Math.abs(x)>=10000?x.toExponential(3):String(+x.toFixed(6));
const par=x=>x<0?"("+fmt(x)+")":fmt(x);

// 由倍率的符号和大小判断长期趋势，零初值单独处理。
function behavior(e){
  if(e<.5)return ["单调收敛","每次都在同侧向最低点靠近。"];
  if(e===.5)return ["一步收敛","一次更新就能到达最低点。"];
  if(e<1)return ["震荡收敛","反复跨过零点，距离逐步缩小。"];
  if(e===1)return ["等幅震荡","参数只改变符号，损失保持不变。"];
  return ["震荡发散","每次越过零点后，离零点更远。"];
}
function stopReason(){
  if(current()===0)return "已位于最优点。";
  if(eta<1 && Math.abs(current())<1e-6)return "已达到收敛精度 |w| < 10⁻⁶。";
  if(Math.abs(current())>=1000)return "已触发发散保护 |w| ≥ 1000。";
  if(historyW.length>=501)return "已完成 500 次更新，达到上限。";
  return "";
}
// 检查显示的数字代入后是否仍是等式；只要舍入改变了等式就用约等号。
const value=x=>Number(fmt(x));
const equal=(left,right)=>Math.abs(left-right)<=4*Number.EPSILON*Math.max(Math.abs(left),Math.abs(right))?" = ":" ≈ ";
function display(){
  const w=current(), g=gradient(w), n=update(w,eta), q=1-2*eta;
  const [name,desc]=historyW[0]===0?["已位于最优点","梯度为零，参数保持不变。"]:behavior(eta);
  $("pointer").style.left=((eta-.01)/1.19*100)+"%";
  $("status").dataset.mode=historyW[0]===0?0:eta<.5?0:eta===.5?1:eta<1?2:eta===1?3:4;
  const ratio=eta===.5?"更新后权重和损失都为零。":eta===1?"损失保持不变。":
    "距零点"+(eta<1?"缩短 ":"增加 ")+fmt(100*Math.abs(1-Math.abs(q)))+"%，损失 × "+fmt(q*q);
  $("status").innerHTML="<b>● "+name+"</b>"+desc+
    (historyW[0]===0?"":"<br>q = "+fmt(q)+"，q² = "+fmt(q*q)+"<br>"+ratio);
  $("metrics").innerHTML=[["迭代次数 t",historyW.length-1],["学习率 η",eta],["当前参数 w",w],["损失 L(w)",loss(w)],["梯度 2w",g],["下一步参数",n]]
    .map(([k,v])=>"<div><dt>"+k+"</dt><dd>"+fmt(v)+"</dd></div>").join("");
  const delta=-eta*g;
  $("direction").textContent="Δw = −η × 2w"+equal(-eta*value(g),value(delta))+fmt(delta)+
    "　"+(w===0?"停在最低点":w>0?"向左更新":"向右更新");
  // 用当前参数和梯度的显示精度，区分精确结果和四舍五入后的近似值。
  const expression=value(w)-eta*value(g);
  $("formula").innerHTML="L(w)"+equal(loss(w),loss(value(w)))+par(w)+"²"+equal(loss(value(w)),value(loss(w)))+fmt(loss(w))+
    "<br>L′(w)"+equal(g,2*value(w))+"2 × "+par(w)+equal(2*value(w),value(g))+fmt(g)+
    "<br>w<sub>t+1</sub> = w<sub>t</sub> − η · 2w<sub>t</sub><br>"+equal(n,expression)+
    fmt(w)+" − "+eta+" × "+par(g)+equal(expression,value(n))+"<b>"+fmt(n)+"</b>";
  $("play").disabled=playing||moving||!!stopReason();
  $("pause").disabled=!playing&&!moving;
  $("step").disabled=$("play").disabled;
}
// Canvas 使用 CSS 像素作图，按屏幕像素密度调整内部尺寸。
function surface(el){
  const W=el.clientWidth,H=el.clientHeight,d=window.devicePixelRatio||1;
  if(el.width!==Math.round(W*d)||el.height!==Math.round(H*d)){
    el.width=Math.round(W*d); el.height=Math.round(H*d);
  }
  const c=el.getContext("2d");
  c.setTransform(d,0,0,d,0,0); c.clearRect(0,0,W,H);
  c.font="12px system-ui";
  return {c,W,H};
}
function path(c,points,color,width=2,dash=[]){
  c.beginPath(); c.setLineDash(dash);
  points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
  c.strokeStyle=color;c.lineWidth=width;c.stroke();c.setLineDash([]);
}
function dot(c,x,y,r,color){
  c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=color;c.fill();
}
function label(c,s,x,y,align="center",color="#586c8a"){
  c.textAlign=align;c.fillStyle=color;c.fillText(s,x,y);
}
// 绘制网格，返回将数学坐标映射到屏幕坐标的两个函数。
function axes(el,x0,x1,y0,y1,xName,yName,cols=4){
  const {c,W,H}=surface(el);
  // 最长刻度可能在中间（如 18.75 比 25 宽），连负号一起测量。
  const ticks=Array.from({length:5},(_,j)=>fmt(y0+(y1-y0)*j/4));
  const left=Math.max(34,...ticks.map(t=>Math.ceil(c.measureText(t).width)+14));
  if(W<410 && x1>99)cols=2;
  const X=x=>left+(W-left-25)*(x-x0)/(x1-x0);
  const Y=y=>H-29-(H-51)*(y-y0)/(y1-y0);
  for(let i=0;i<=cols;i++){
    const x=x0+(x1-x0)*i/cols;
    path(c,[[X(x),Y(y0)],[X(x),Y(y1)]],x===0?"#aab9d4":"#e8edf6",1);
    label(c,fmt(x),X(x),H-10);
  }
  for(let j=0;j<=4;j++){
    const y=y0+(y1-y0)*j/4;
    path(c,[[X(x0),Y(y)],[X(x1),Y(y)]],y===0?"#aab9d4":"#e8edf6",1);
    label(c,fmt(y),left-7,Y(y)+4,"right");
  }
  label(c,yName,5,13,"left");label(c,xName,W-2,13,"right");
  return {c,X,Y,W,H};
}
function plot(el,values,title,color,signed=false){
  const max=Math.max(...values.map(Math.abs))||1;
  const top=max>=100? Math.ceil(max/100)*100:Math.ceil(max*4)/4;
  const {c,X,Y}=axes(el,0,Math.max(12,Math.ceil((values.length-1)/4)*4),signed?-top:0,top,"迭代次数 t",title);
  const pts=values.map((v,i)=>[X(i),Y(v)]);
  if(el===$("loss"))lossPoints=pts;
  path(c,pts,color,2.2);
  if(pts.length<=40)pts.forEach(([x,y])=>dot(c,x,y,2.3,color));
  dot(c,...pts[pts.length-1],4,color);
}
let curvePoints=[],lossPoints=[];
function drawCurve(){
  const w=current(),next=update(w,eta);
  const a=Math.max(5,Math.ceil(Math.max(...historyW.map(Math.abs),Math.abs(next))*1.05));
  const {c,X,Y,W}=axes($("curve"),-a,a,0,a*a,"参数 w","损失 L(w)",Wider()?10:4);
  const pt=v=>[X(v),Y(loss(v))];
  const points=Array.from({length:201},(_,i)=>pt(a*(i/100-1)));
  const fill=c.createLinearGradient(0,22,0,Y(0));
  fill.addColorStop(0,"#555bf124");fill.addColorStop(1,"#555bf103");
  path(c,points,blue,2.8);c.fillStyle=fill;c.fill();
  dot(c,X(0),Y(0),4,teal);label(c,"(0, 0)",X(0),Y(0)-14,"center",teal);
  curvePoints=historyW.map(pt);
  if($("dots").checked)curvePoints.slice(0,-1).forEach(p=>dot(c,...p,4,"#abb4ff"));
  // 切线固定在本轮真实起点，箭头沿参数轴指向更新后的横坐标。
  if($("line").checked){
    c.save();c.beginPath();c.rect(X(-a),Y(a*a),X(a)-X(-a),Y(0)-Y(a*a));c.clip();
    path(c,[-a,a].map(v=>[X(v),Y(loss(w)+gradient(w)*(v-w))]),"#ed8c38",2,[6,4]);c.restore();
  }
  const [x,y]=pt(w),end=X(next),dir=Math.sign(end-x);
  path(c,[[x,y],[x,Y(0)]],"#9299ec",1,[4,4]);
  if(Math.abs(x-end)>3){
    const h=Math.min(7,Math.abs(x-end)/2),b=Math.max(32,y-14);
    path(c,[[x,b],[end,b]],purple);
    path(c,[[end-dir*h,b-h*.6],[end,b],[end-dir*h,b+h*.6]],purple);
  }
  // 空心圈预告下一步。两点靠近时加大圈半径，避免盖住当前点。
  if(next!==w){
    c.beginPath();c.arc(end,Y(loss(next)),Math.abs(end-x)<13?12:7,0,2*Math.PI);
    c.strokeStyle=purple;c.lineWidth=2.5;c.stroke();
  }
  // 平滑插值仅用于显示，真实参数在整步结束时才更新。
  const pos=pt(w+(next-w)*progress*progress*(3-2*progress));
  dot(c,...pos,13,"#5259eb31");dot(c,...pos,9,"white");dot(c,...pos,7,blue);
  function Wider(){return $("curve").clientWidth>420}
}
function redraw(){
  drawCurve();plot($("loss"),historyW.map(loss),"损失 L(w)",teal);
}
// 标题装饰：一组等距曲线，无实验数据。
function banner(){
  if(!$("art").clientWidth)return;
  const {c,W,H}=surface($("art"));
  for(let k=0;k<18;k++){
    const pts=Array.from({length:121},(_,i)=>{
      const t=i/120;
      return [W*t,H*(.23+.023*k+.34*Math.cos(6*t-k*.065)-.29*t)];
    });
    path(c,pts,k===8?blue:"#7983ec55",k===8?2:1);
    if(k===8)for(const j of [16,27,36,43,48]){
      dot(c,...pts[j],6,"white");dot(c,...pts[j],4,blue);
    }
  }
}
// 暂停保留 progress，再次播放或单步时完成这一轮。
function halt(){
  cancelAnimationFrame(frame);playing=false;moving=false;previous=null;
}
function tick(time){
  if(!moving)return;
  if(previous!==null)progress=Math.min(1,progress+(time-previous)*speed/850);
  previous=time;
  if(progress===1){
    historyW.push(update(current(),eta));progress=0;
    if(!playing||stopReason()){
      halt();$("notice").textContent=stopReason()||"已完成一次更新。";
    }
    display();redraw();
  }else drawCurve();
  if(moving)frame=requestAnimationFrame(tick);
}
function begin(auto){
  if(moving||stopReason())return;
  $("tip").hidden=true;playing=auto;moving=true;previous=null;
  $("notice").textContent=auto?"连续运行中，可随时暂停。":"正在执行一步…";
  display();frame=requestAnimationFrame(tick);
}
function reset(message){
  $("tip").hidden=true;halt();progress=0;historyW=[+$("start").value];eta=+$("rate").value;
  $("initial").value=historyW[0];$("eta").value=eta;
  mark("presets",eta);display();redraw();
  $("notice").textContent=message+(stopReason()||"");
}
$("play").onclick=()=>begin(true);
$("step").onclick=()=>begin(false);
$("pause").onclick=()=>{halt();display();$("notice").textContent="已暂停，数值保留在最近完成的一步。"};
$("reset").onclick=()=>reset("已重置，保留当前设置。");
$("dots").onchange=$("line").onchange=drawCurve;
// 数值框按回车或移出焦点提交，非法输入恢复原值。
for(const [box,slider] of [["eta","rate"],["initial","start"]]){
  const field=$(box),range=$(slider);
  range.oninput=()=>reset("参数已修改，已重新初始化。");
  field.onkeydown=e=>{if(e.key==="Enter")field.blur()};
  field.onchange=()=>{
    if(!field.value||!field.validity.valid){
      field.value=range.value;halt();display();
      $("notice").textContent="请输入 "+range.min+" 至 "+range.max+"，步长 "+range.step+"。已恢复原值。";
      return;
    }
    range.value=field.value;range.oninput();
  };
}
function mark(id,value){
  for(const b of $(id).children)b.setAttribute("aria-pressed",+b.value===value);
}
function choices(id,values,action){
  for(const v of values){
    const b=document.createElement("button");
    b.value=v;b.textContent=id==="speed"?v+"×":v===1?"1.0":String(v);
    b.onclick=()=>action(v);$(id).append(b);
  }
}
choices("presets",rates,v=>{$("rate").value=v;$("rate").oninput()});
choices("speed",[.5,1,2,4],v=>{speed=v;mark("speed",v)});
mark("speed",1);

// 对照实验只计算一次 5 × 21 个离散位置。时间轴控制显示到哪一步。
let combined=true, raceStep=0, raceTimer=null, guessIndex=-1;
const palette=["#008876","#2563eb","#813ad0","#bd6509","#d73c46"];
rates.forEach((e,i)=>{
  const btn=document.createElement("button");
  btn.innerHTML="<b>"+"ABCDE"[i]+"</b>η = "+e;
  btn.style.setProperty("--group",palette[i]);
  btn.onclick=()=>{
    guessIndex=i;
    Array.from($("bets").children).forEach((b,k)=>b.setAttribute("aria-pressed",k===i));
    $("guess").textContent="你预测 "+"ABCDE"[i]+" 组最快。点击「运行对照实验」验证。";
  };
  $("bets").append(btn);
});
function pauseRace(){
  clearInterval(raceTimer);raceTimer=null;
  $("race").textContent=raceStep===20?"重播":"播放";
}
function playRace(){
  pauseRace();
  if(raceStep===20)raceStep=0;
  $("race").textContent="暂停";
  drawGroups();
  raceTimer=setInterval(()=>{
    raceStep++;
    if(raceStep===20)pauseRace();
    drawGroups();
  },550);
}
function seek(t){
  raceStep=Math.max(0,Math.min(20,t));pauseRace();drawGroups();
}
$("race").onclick=()=>raceTimer===null?playRace():pauseRace();
$("timeline").oninput=event=>seek(+event.target.value);
$("rewind").onclick=()=>seek(raceStep-1);
$("advance").onclick=()=>seek(raceStep+1);
$("finish").onclick=()=>seek(20);

// 横轴固定为 0 至 20 步，竖虚线对应表格中的当前步。点图也可直接定位。
function drawRacePlot(el,items,signed){
  const series=items.map(item=>signed?item.values:item.values.map(loss));
  const max=Math.max(...series.flat().map(Math.abs));
  const top=max>100?Math.ceil(max/100)*100:max;
  const {c,X,Y}=axes(el,0,20,signed?-top:0,top,"迭代次数 t",signed?"参数 w":"损失 L(w)");
  path(c,[[X(raceStep),Y(top)],[X(raceStep),Y(signed?-top:0)]],"#8492c1",1.5,[4,3]);
  series.forEach((values,i)=>{
    const pts=values.slice(0,raceStep+1).map((v,t)=>[X(t),Y(v)]);
    const color=items[i].color;
    path(c,pts,color,2.1);
    pts.forEach(p=>dot(c,...p,2.3,color));
    dot(c,...pts[raceStep],8,color+"26");dot(c,...pts[raceStep],4.5,color);
  });
  el.onclick=event=>seek(Math.round((event.clientX-el.getBoundingClientRect().left-X(0))/(X(1)-X(0))));
}
function drawGroups(){
  if(!experiments.length)return;
  const t=raceStep;
  $("timeline").value=t;$("clock").textContent="第 "+t+" / 20 步";
  $("rewind").disabled=t===0;$("advance").disabled=$("finish").disabled=t===20;
  $("weightCol").textContent="参数 w（第 "+t+" 步）";
  $("lossCol").textContent="损失 L（第 "+t+" 步）";
  experiments.forEach(({tr,values})=>{
    tr.cells[5].textContent=fmt(values[t]);tr.cells[6].textContent=fmt(loss(values[t]));
  });
  const response=guessIndex===-1?"":guessIndex===1?"猜对了！":"你的预测是 "+"ABCDE"[guessIndex]+" 组。";
  $("finding").textContent=t===0?"五组从同一点出发。先观察哪一组在第一步就到达零点。":
    response+"B 组只用一步就到达零点。"+(t<=2?"此时 C、D、E 三组都已跨过零点，比较它们的损失。":
    "第 "+t+" 步，C、D、E 组的损失分别为 "+[2,3,4].map(i=>fmt(loss(experiments[i].values[t]))).join("、")+"。三组都换边，损失却分别下降、持平和上升。");
  $("combined").hidden=!combined;$("groups").hidden=combined;
  $("overlay").setAttribute("aria-pressed",combined);
  $("split").setAttribute("aria-pressed",!combined);
  if(combined){
    $("viewInfo").textContent="点击图中任意一步可定位。E 组数值较大，默认隐藏曲线。";
    const visible=experiments.filter(item=>item.check.checked);
    drawRacePlot($("params"),visible,true);drawRacePlot($("costs"),visible,false);
  }else{
    $("viewInfo").textContent="各组纵轴独立缩放。点击任一图表可同步定位。";
    experiments.forEach(item=>{
      drawRacePlot(item.param,[item],true);drawRacePlot(item.cost,[item],false);
    });
  }
}
$("overlay").onclick=()=>{combined=true;drawGroups()};
$("split").onclick=()=>{combined=false;drawGroups()};
$("run").onclick=()=>{
  pauseRace();
  if(!$("results").hidden && active==="compare"){
    $("results").hidden=true;$("prompt").hidden=false;
    $("run").textContent="运行对照实验 →";experiments=[];guessIndex=-1;
    for(const b of $("bets").children)b.setAttribute("aria-pressed",false);
    $("guess").textContent="重新选择一组，或直接运行。";
    return;
  }
  $("prompt").hidden=true;$("legend").replaceChildren();combined=true;
  $("results").hidden=false;$("groups").replaceChildren();$("rows").replaceChildren();
  experiments=rates.map((e,i)=>{
    const values=[4],group="ABCDE"[i];
    for(let t=0;t<20;t++)values.push(update(values[t],e));
    const row=document.createElement("div");row.className="group";
    row.innerHTML="<b>"+group+" 组<br>η = "+e+"</b><div><canvas></canvas></div><div><canvas></canvas></div>";
    $("groups").append(row);
    const [param,cost]=row.querySelectorAll("canvas");
    param.setAttribute("aria-label",group+"组参数轨迹");cost.setAttribute("aria-label",group+"组损失曲线");
    const tr=document.createElement("tr");
    const q=1-2*e;
    for(const v of [group,e,4,fmt(q),fmt(q*q),fmt(values[20]),fmt(loss(values[20])),behavior(e)[0]]){
      const td=document.createElement("td");td.textContent=v;tr.append(td);
    }
    $("rows").append(tr);
    const label=document.createElement("label"),check=document.createElement("input"),color=palette[i];
    check.type="checkbox";check.checked=i!==4;
    label.style.color=color;check.style.accentColor=color;
    label.append(check,group+" · η = "+e);$("legend").append(label);
    check.onchange=()=>{
      if(!experiments.some(r=>r.check.checked)){
        check.checked=true; $("viewInfo").textContent="请至少保留一组。先选中另一组，再取消本组。";return;
      }
      drawGroups();
    };
    tr.cells[0].style.color=color;row.firstElementChild.style.color=color;
    return {values,param,cost,check,color,tr};
  });
  raceStep=0;
  $("run").textContent="重新预测 ↻";
  if(active==="compare")playRace();else drawGroups();
};
// 查看已完成的迭代。相同位置可对应多步，损失图能按横轴逐步查询。
for(const el of [$("curve"),$("loss")]){
  el.onpointerleave=()=>{$("tip").hidden=true};
  el.onpointermove=event=>{
    const tip=$("tip");tip.hidden=true;
    if(moving)return;
    const rect=el.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
    const main=el===$("curve"),points=main?curvePoints:lossPoints;
    let index=-1,best=16;
    points.forEach(([px,py],i)=>{
      if(main&&!$("dots").checked&&i<historyW.length-1)return;
      const distance=Math.hypot(px-x,py-y);
      if(distance<=best){best=distance;index=i}
    });
    if(index<0)return;
    const w=historyW[index];
    tip.textContent="第 "+index+" 步　η = "+eta+"\n参数 "+fmt(w)+"\n损失 "+fmt(loss(w))+"\n梯度 "+fmt(gradient(w));
    tip.hidden=false;
    tip.style.left=Math.max(4,Math.min(innerWidth-tip.offsetWidth-8,event.clientX+14))+"px";
    tip.style.top=Math.max(4,Math.min(innerHeight-tip.offsetHeight-8,event.clientY+14))+"px";
  };
}
window.addEventListener("scroll",()=>{$("tip").hidden=true});

// 入门页只改变样例，点击按钮才会替换实验参数。
function sample(){
  const w=+$("sample").value;
  $("sampleW").textContent=$("sampleY").textContent=$("sampleValue").textContent=fmt(w);
  $("sampleL").textContent=fmt(loss(w));
  $("sampleEq").textContent="L = ("+fmt(w)+" − 0)² = "+fmt(loss(w));
  $("sampleAdvice").textContent=w===0?"预测正好等于目标，损失已经达到最小值。试试另一个起点。":
    (w>0?"预测偏高，向左调小权重。":"预测偏低，向右调大权重。")+"换成 "+fmt(-w)+" 后，损失仍是 "+fmt(loss(w))+"，但调整方向恰好相反。";
}
$("sample").oninput=sample;
function launch(w,e){
  $("start").value=w;$("rate").value=e;
  go("lab");reset("已载入示例，点击「单步执行」验证。");
}
$("trySample").onclick=()=>launch(+$("sample").value,.1);

// 每个小节单独记住参数。h 始终大于零，避免把割线公式的 0/0 当作导数。
const demos=[
  {task:"让割线靠近切线",name:"两点间距 h",min:.01,max:2,step:.01,start:1.6,buttons:[2,.5,.01]},
  {task:"让下一步恰好落在零点",name:"学习率 η",min:.01,max:1.2,step:.01,start:.1,buttons:[.1,.5,.8,1.1]},
  {task:"观察前 8 步，找出收敛边界",name:"学习率 η",min:.01,max:1.2,step:.01,start:.8,buttons:[.2,.8,.99,1,1.01]},
  {task:"固定 η = 0.5，改变曲线的陡峭程度",name:"二次项系数 a",min:.5,max:2.5,step:.05,start:2,buttons:[.5,1,2,2.5]}
];
demos.forEach(d=>d.v=d.start);
let baseW=2;
function configureSketch(){
  const d=demos[lessonIndex],slider=$("dial");
  $("task").textContent=d.task;$("quantity").textContent=d.name;
  slider.min=d.min;slider.max=d.max;slider.step=d.step;slider.value=d.v;
  $("minimum").textContent=d.min;$("maximum").textContent=d.max;
  $("shortcuts").replaceChildren();
  choices("shortcuts",d.buttons,v=>{slider.value=v;slider.oninput()});
  if(lessonIndex===0){
    const change=document.createElement("button");
    change.textContent="切换到 w = "+(-baseW);
    change.onclick=()=>{baseW=-baseW;configureSketch()};
    $("shortcuts").append(change);
  }
  if(!$("theory").hidden)drawSketch();
}
$("dial").oninput=()=>{demos[lessonIndex].v=+$("dial").value;drawSketch()};
$("restoreSketch").onclick=()=>{
  const d=demos[lessonIndex];d.v=d.start;
  if(!lessonIndex)baseW=2;
  configureSketch();
};
// 在同一坐标系中比较割线与切线，或比较不同曲率下的抛物线。
function drawSketch(){
  const i=lessonIndex,d=demos[i],v=d.v,el=$("proof"),orange="#ce670b";
  $("amount").textContent=fmt(v);mark("shortcuts",v);
  function explain(keys,formula,note){
    $("proofKey").innerHTML=keys.map(([name,color])=>'<span style="color:'+color+'">● '+name+'</span>').join("");
    $("substitute").textContent=formula;$("explain").textContent=note;
    el.setAttribute("aria-label",d.task+"。"+formula+"。"+note);
  }
  if(i===2){
    const q=1-2*v, values=[4];
    for(let t=1;t<=8;t++)values.push(update(values[t-1],v));
    const bound=Math.max(5,Math.ceil(Math.abs(values[8])));
    const {c,X,Y}=axes(el,0,8,-bound,bound,"迭代次数 t","参数 w");
    const pts=values.map((w,t)=>[X(t),Y(w)]);
    path(c,pts,blue,2.2);
    pts.forEach(([x,y],t)=>dot(c,x,y,4,values[t]<0?purple:blue));
    explain([["非负参数",blue],["负参数",purple]],"q = "+fmt(q)+"　　q² = "+fmt(q*q),
      behavior(v)[0]+"。第 8 步损失约为 "+fmt(loss(values[8]))+"。"+(q<0?"参数每一步都换边。":"参数不换边。")+"试着对比 0.2 和 0.8。");
    return;
  }
  const bound=i===0?5:i===1?6:5,top=i===0?25:i===1?36:64;
  const {c,X,Y}=axes(el,-bound,bound,0,top,"权重 w","损失 L",el.clientWidth>395?bound*2:4);
  const xy=(x,a=1)=>[X(x),Y(a*x*x)];
  function bowl(a,color,dash=[]){
    path(c,Array.from({length:161},(_,j)=>xy(bound*(j/80-1),a)),color,2.5,dash);
  }
  function point(x,a,color){
    dot(c,...xy(x,a),8,color+"26");dot(c,...xy(x,a),5,color);
  }
  if(i===0){
    bowl(1,blue);
    const w=baseW;
    c.save();c.beginPath();c.rect(X(-bound),Y(top),X(bound)-X(-bound),Y(0)-Y(top));c.clip();
    for(const [slope,color,dash] of [[2*w+v,orange,[]],[2*w,teal,[6,4]]]){
      path(c,[-bound,bound].map(x=>[X(x),Y(w*w+slope*(x-w))]),color,2.4,dash);
    }
    c.restore();
    point(w,1,blue);point(w+v,1,orange);
    explain([["割线",orange],["切线（虚线）",teal]],"割线斜率 = "+fmt(2*w+v)+"　切线斜率 = "+2*w,
      "固定 w = "+w+"，两条线的斜率相差 "+fmt(v)+"。"+(v<.1?"两条线几乎重合。h 仍大于零，割线斜率还没等于导数。":"把 h 向左拖，观察差距如何缩小。"));
  }else if(i===1){
    const n=update(4,v);
    bowl(1,blue);
    const pts=[4,n].map(x=>xy(x));
    pts.forEach(([x,y])=>path(c,[[x,y],[x,Y(0)]],"#8795cc",1,[3,3]));
    const y=Y(28),h=Math.min(7,(X(4)-X(n))*.6);
    path(c,[[X(4),y],[X(n),y]],purple);
    path(c,[[X(n)+h,y-h],[X(n),y],[X(n)+h,y+h]],purple);
    point(4,1,blue);point(n,1,purple);
    explain([["起点 w₀ = 4",blue],["下一步 w₁ = "+fmt(n),purple]],
      "w₁ = 4 − "+v+" × 8 = "+fmt(n),
      "损失从 16 变为 "+fmt(loss(n))+"。"+behavior(v)[1]);
  }else{
    bowl(1,teal,[5,4]);bowl(v,blue);
    point(4,v,blue);
    const q=1-v;
    explain([["参考 w²（虚线）",teal],["当前 "+v+"w²",blue]],
      "梯度 = "+fmt(8*v)+"　　w₁ = "+fmt(4*q),
      "固定 w₀ = 4，q = 1 − a = "+fmt(q)+"。"+behavior(v/2)[0]+"。"+(v===1?"两条曲线重合。":"把 a 调到 1、2 和 2.5，比较更新结果。"));
  }
}

// 理论章节按学习进度切换，最后一步进入对照实验。
const lessons=Array.from($("lessons").children);
let lessonIndex=0;
function showLesson(i){
  lessonIndex=i;configureSketch();
  lessons.forEach((item,k)=>{
    item.hidden=i!==k;
    $("lessonTabs").children[k].setAttribute("aria-pressed",i===k);
  });
  $("prevLesson").disabled=i===0;
  $("nextLesson").textContent=i===lessons.length-1?"进入对照实验 →":"下一节 →";
  window.scrollTo(0,0);
}
Array.from($("lessonTabs").children).forEach((button,i)=>button.onclick=()=>showLesson(i));
$("prevLesson").onclick=()=>showLesson(lessonIndex-1);
$("nextLesson").onclick=()=>lessonIndex===lessons.length-1?go("compare"):showLesson(lessonIndex+1);

// 每题保存最近一次选择，重复选择不会重复计分。
const questions=[
  {title:"学习率越大，收敛就越快吗？",task:"从 4 出发，哪一个学习率会让参数离零点越来越远？",
   options:["η = 0.05","η = 0.5","η = 1.1"],answer:2,w:4,e:1.1,
   why:"三组的 |q| 分别是 0.9、0 和 1.2。最后一组每步离零点远 20%，第一步就到了 −4.8。"},
  {title:"为什么有时一步就能到零？",task:"从 −3 出发，设置 η = 0.5。完成一步后，权重是多少？",
   options:["0","−1.5","3"],answer:0,w:-3,e:.5,
   why:"梯度为 −6，所以 −3 − 0.5 × (−6) = 0。此时 q = 0，换任何初值都能一步到零。"},
  {title:"参数来回震荡，损失会怎样？",task:"从 4 出发，设置 η = 0.8。预测前三次更新中损失的变化。",
   options:["交替上升和下降","每一步都下降","每一步都上升"],answer:1,w:4,e:.8,
   why:"参数乘以 −0.6，符号交替。损失乘以 0.36，依次从 16 降到 5.76、2.0736、0.746496。"}
];
function score(){
  $("score").textContent="答对 "+questions.filter(q=>q.correct).length+" / "+questions.length+" 题";
}
function buildQuiz(){
  questions.forEach((q,i)=>{
    const card=document.createElement("section");
    card.innerHTML="<small>问题 0"+(i+1)+"</small><h2>"+q.title+"</h2><p>"+q.task+"</p>";
    const result=document.createElement("div");
    result.className="answer";result.hidden=true;
    result.innerHTML='<p role="status"></p><button>前往实验验证 →</button>';
    result.lastElementChild.onclick=()=>launch(q.w,q.e);
    q.options.forEach((text,j)=>{
      const btn=document.createElement("button");
      btn.textContent="ABC"[j]+"　"+text;btn.className="option";
      btn.onclick=()=>{
        q.correct=j===q.answer;
        card.querySelectorAll(".option").forEach(b=>{b.className="option";b.setAttribute("aria-pressed",b===btn)});
        btn.classList.add(q.correct?"right":"wrong");
        result.hidden=false;
        result.firstElementChild.textContent=(q.correct?"答对了！":"再试一次。")+q.why;
        score();
      };
      card.append(btn);
    });
    card.append(result);$("questions").append(card);
  });
  score();
}

// 通过地址栏片段切换章节。只重绘可见的 Canvas，避免隐藏画布宽度为零。
const pages=Array.from(document.querySelectorAll("article"));
const links=Array.from(document.querySelectorAll("nav a"));
let active="";
function resize(){
  if(active==="intro")banner();
  if(active==="lab")redraw();
  if(active==="compare")drawGroups();
  if(active==="theory")drawSketch();
}
function go(id){
  pauseRace();
  const i=Math.max(0,pages.findIndex(p=>p.id===id));
  if(moving){
    halt();display();$("notice").textContent="切屏时已暂停，点击开始可继续。";
  }
  $("tip").hidden=true;
  active=pages[i].id;
  pages.forEach((page,j)=>{
    page.hidden=j!==i;
    if(i===j)links[j].setAttribute("aria-current","page");
    else links[j].removeAttribute("aria-current");
  });
  const prev=(i+pages.length-1)%pages.length,next=(i+1)%pages.length;
  $("back").href=links[prev].hash;$("forward").href=links[next].hash;
  $("back").textContent="← "+links[prev].textContent;
  $("forward").textContent=links[next].textContent+" →";
  $("pageNumber").textContent=(i+1)+" / "+pages.length;
  if(location.hash!=="#"+active && (location.hash||i)){
    // 个别浏览器限制本地文件的历史记录写入，此时改用普通锚点。
    try{history.pushState(null,"","#"+active)}
    catch{location.hash=active}
  }
  window.scrollTo(0,0);resize();
}
try{
  sample();display();showLesson(0);buildQuiz();
  go(location.hash.slice(1));
  window.addEventListener("hashchange",()=>go(location.hash.slice(1)));
  window.addEventListener("resize",resize);
  // 同一章节内再次点击导航仍然回到页首。
  document.querySelectorAll('a[href^="#"]').forEach(link=>{
    link.onclick=event=>{
      if(event.metaKey||event.ctrlKey||event.shiftKey)return;
      event.preventDefault();go(link.hash.slice(1));
    };
  });
}catch(error){
  $("error").hidden=false;
  $("error").textContent="页面初始化失败。请保留完整的项目文件，使用新版 Chrome 或 Safari 重新打开。";
  console.error(error);
}
