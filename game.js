(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const canvas = $('#worldMap'), ctx = canvas.getContext('2d');
  const colors = ['#d7efa9', '#9bd9d0', '#f0ce8a', '#e6a6bb'];
  const forms = [
    {name:'Human', icon:'♙', kind:'people'}, {name:'Canopy folk', icon:'♧', kind:'tree'},
    {name:'Glasswing', icon:'✧', kind:'bird'}, {name:'River wolf', icon:'◈', kind:'animal'}, {name:'Mosskin', icon:'❋', kind:'fungal'}
  ];
  const regions = ['Amazon Basin','East African Rift','Himalayan Foothills','Sundaland','Pacific Northwest','Congo Basin','Siberian Taiga','Andean Highlands','Mediterranean Coast','Great Lakes'];
  const initialJournal = [
    {year:2046,month:'JAN',title:'A new world begins',text:'Gaia-01 enters a new age. Every living thing is part of the story.'},
    {year:2046,month:'JAN',title:'The first life gathers',text:'Communities are beginning to take root across the continents.'},
    {year:2046,month:'JAN',title:'An old forest breathes',text:'The Amazon canopy remains one of the planet’s richest living systems.'}
  ];
  function makeState(){
    const starts=[[-122,47],[-3,37],[31,-1],[104,15],[-72,-13],[20,10],[135,45],[78,28],[18,-23],[29,40],[116,-2],[-45,-5],[25,0],[84,26],[102,18],[9,48],[151,-25],[-100,40],[44,31],[-7,31]];
    return {version:1,year:2046,month:0,population:8200000000,era:0,eco:74,climate:68,biodiversity:72,water:79,view:{zoom:1,panX:0,panY:0},players:[{id:1,name:'Ari',form:0,age:24,health:92,lat:47,lng:-122,selected:true,alive:true,color:colors[0],generations:0}],settlements:starts.map((p,i)=>({name:['North Coast','Old Harbour','Rift Valley','Jade River','Acre Hollow'][i%5],lat:p[1],lng:p[0],size:i%4+1,population:Math.round(260000+Math.random()*1200000)})),
      creatures:Array.from({length:48},()=>({lat:-62+Math.random()*124,lng:-174+Math.random()*348,form:Math.floor(Math.random()*5),group:1+Math.floor(Math.random()*7),dir:Math.random()<.5?-1:1})),species:[{name:'Homo sapiens',icon:'♙',population:'8.2B',trend:'+0.4%'},{name:'Old-growth cedar',icon:'♧',population:'430B',trend:'+1.2%'},{name:'River wolf',icon:'◈',population:'2.8M',trend:'+3.7%'},{name:'Glasswing moth',icon:'✧',population:'6.1B',trend:'+0.8%'},{name:'Mosskin colonies',icon:'❋',population:'94M',trend:'NEW'}],journal:initialJournal,simTicks:0,selectedPlayer:1,lastSaved:Date.now()};
  }
  function loadState(){try{const raw=localStorage.getItem('terra-world-v1');if(!raw)return makeState();const s=JSON.parse(raw);if(!s||!Array.isArray(s.players)||!Array.isArray(s.creatures))return makeState();return {...makeState(),...s,view:{zoom:1,panX:0,panY:0,...s.view}}}catch(_){return makeState()}}
  let state=loadState(),running=true,speed=1,currentLayer=0,toastTimer,drawW=0,drawH=0,dpr=1,frame=0,dragging=null,ticker;
  const monthNames=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  const continents=[
    [[-168,70],[-153,61],[-137,59],[-130,51],[-124,49],[-124,41],[-117,32],[-108,28],[-105,22],[-97,17],[-90,19],[-85,22],[-82,26],[-80,31],[-75,35],[-68,45],[-60,50],[-57,55],[-65,59],[-78,60],[-88,64],[-96,69],[-110,72],[-125,72],[-139,69],[-153,72]],
    [[-81,12],[-73,10],[-65,8],[-58,5],[-50,1],[-47,-5],[-50,-12],[-54,-19],[-59,-27],[-64,-37],[-69,-50],[-74,-55],[-78,-47],[-77,-36],[-80,-25],[-81,-12]],
    [[-10,72],[2,70],[12,66],[25,68],[36,65],[44,59],[58,56],[67,57],[75,61],[85,59],[98,55],[108,53],[119,50],[128,44],[135,42],[141,47],[148,45],[153,52],[161,58],[170,61],[176,55],[169,49],[159,47],[151,43],[143,39],[138,34],[132,32],[127,37],[121,39],[118,34],[122,25],[120,21],[115,19],[109,21],[106,17],[108,10],[104,5],[99,8],[96,15],[91,21],[85,22],[80,9],[77,8],[73,14],[68,22],[61,25],[56,25],[52,18],[48,14],[44,12],[42,17],[39,22],[35,29],[33,34],[26,37],[20,40],[15,45],[10,44],[7,43],[3,43],[-1,43],[-6,44],[-9,48],[-5,53],[-8,58],[-5,63],[-10,68]],
    [[-17,37],[-7,35],[3,36],[12,32],[22,32],[31,31],[34,26],[43,12],[51,11],[48,1],[42,-11],[37,-20],[33,-28],[25,-34],[18,-35],[12,-30],[10,-20],[6,-10],[2,-4],[-5,5],[-9,13],[-15,20],[-17,28]],
    [[-52,60],[-44,60],[-36,65],[-24,70],[-21,77],[-29,83],[-43,82],[-52,76],[-57,68]],
    [[112,-11],[125,-13],[137,-17],[145,-22],[153,-28],[151,-37],[145,-39],[137,-35],[130,-33],[123,-27],[115,-23]],
    [[-180,-72],[-120,-74],[-60,-73],[0,-75],[60,-73],[120,-74],[180,-71],[180,-90],[-180,-90]]
  ];
  const islands=[[[-8,58],[-5,58],[-3,55],[-5,51],[-8,52]],[[-18,35],[-13,35],[-13,28],[-17,27]],[[-10,5],[-1,5],[2,-4],[-4,-6]],[[-82,10],[-77,9],[-78,1],[-81,0]],[[-74,20],[-68,21],[-67,18],[-72,17]],[[-8,62],[-5,63],[-5,60],[-8,60]],[[130,31],[135,34],[141,42],[145,44],[143,37],[138,33],[134,30]],[[95,5],[105,7],[117,1],[130,-3],[138,-6],[132,-9],[120,-7],[112,-5],[105,-2],[98,-1]],[[46,-13],[50,-16],[49,-24],[45,-25],[43,-18]],[[166,-35],[178,-38],[176,-45],[168,-47]]];
  function activePlayer(){return state.players.find(p=>p.id===state.selectedPlayer&&p.alive)||state.players.find(p=>p.alive)||state.players[0]}
  function addEvent(title,text){state.journal.unshift({year:state.year,month:monthNames[state.month],title,text});state.journal=state.journal.slice(0,60);updateJournal()}
  function notify(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2300)}
  function save(show=false){state.lastSaved=Date.now();try{localStorage.setItem('terra-world-v1',JSON.stringify(state));$('#saveStatus').textContent='SAVED JUST NOW';if(show)notify('World saved to this device.')}catch(_){$('#saveStatus').textContent='SAVE UNAVAILABLE'}}
  function fmtPopulation(n){if(n>=1e9)return(n/1e9).toFixed(1)+'B';if(n>=1e6)return(n/1e6).toFixed(1)+'M';return Math.round(n/1e3)+'K'}
  function coords(lat,lng){const p=lat>=0?`${Math.abs(lat).toFixed(0)}°N`:`${Math.abs(lat).toFixed(0)}°S`;const q=lng>=0?`${lng.toFixed(0)}°E`:`${Math.abs(lng).toFixed(0)}°W`;return`${p}, ${q}`}
  function resize(){const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;dpr=Math.min(window.devicePixelRatio||1,2);drawW=r.width;drawH=r.height;canvas.width=Math.round(drawW*dpr);canvas.height=Math.round(drawH*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);render()}
  function project(lng,lat){return{x:(lng+180)/360*drawW,y:(90-lat)/180*drawH}}
  function viewPoint(lng,lat){const p=project(lng,lat);return{x:(p.x-drawW/2)*state.view.zoom+drawW/2+state.view.panX,y:(p.y-drawH/2)*state.view.zoom+drawH/2+state.view.panY}}
  function polygon(points,fill,stroke){ctx.beginPath();points.forEach(([lng,lat],i)=>{const p=viewPoint(lng,lat);i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y)});ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.7;ctx.stroke()}}
  function drawGrid(){ctx.save();ctx.strokeStyle='#c1e0c955';ctx.lineWidth=.55;for(let lat=-60;lat<=60;lat+=30){const p=viewPoint(0,lat);ctx.beginPath();ctx.moveTo(0,p.y);ctx.lineTo(drawW,p.y);ctx.stroke()}for(let lng=-150;lng<=180;lng+=30){const p=viewPoint(lng,0);ctx.beginPath();ctx.moveTo(p.x,0);ctx.lineTo(p.x,drawH);ctx.stroke()}ctx.restore()}
  function drawMap(){
    ctx.clearRect(0,0,drawW,drawH);const sea=ctx.createLinearGradient(0,0,drawW,drawH);sea.addColorStop(0,'#164145');sea.addColorStop(.48,'#1d4b4b');sea.addColorStop(1,'#12383c');ctx.fillStyle=sea;ctx.fillRect(0,0,drawW,drawH);
    ctx.save();ctx.globalAlpha=.12;for(let i=0;i<24;i++){const x=(i*137+40)%drawW,y=(i*79+20)%drawH;ctx.beginPath();ctx.ellipse(x,y,42+i%5*13,17+i%4*9,-.25,0,Math.PI*2);ctx.strokeStyle=i%2?'#89aaa0':'#062b34';ctx.lineWidth=1;ctx.stroke()}ctx.restore();drawGrid();
    const land=ctx.createLinearGradient(0,0,drawW,drawH);land.addColorStop(0,'#849c78');land.addColorStop(.5,'#a1aa7d');land.addColorStop(1,'#768e71');continents.forEach(c=>polygon(c,land,'#c1c9a06b'));islands.forEach(c=>polygon(c,land,'#c1c9a06b'));
    ctx.save();ctx.beginPath();continents.forEach(c=>{c.forEach(([lng,lat],i)=>{const p=viewPoint(lng,lat);i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y)});ctx.closePath()});islands.forEach(c=>{c.forEach(([lng,lat],i)=>{const p=viewPoint(lng,lat);i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y)});ctx.closePath()});ctx.clip();
    const patches=[[-63,-5,35,19,'#466e51'],[22,0,19,22,'#687e4e'],[108,10,34,17,'#61784e'],[104,48,65,11,'#7f977d'],[-120,45,27,20,'#547b5c'],[16,49,25,10,'#a6a06d'],[75,27,24,12,'#b4a071'],[-70,-24,15,32,'#71845c'],[135,-25,32,13,'#aa9b6c'],[-40,70,30,12,'#a4af8b']];patches.forEach(([lng,lat,rx,ry,color])=>{const p=viewPoint(lng,lat);ctx.beginPath();ctx.ellipse(p.x,p.y,rx*drawW/360*state.view.zoom,ry*drawH/180*state.view.zoom,-.18,0,Math.PI*2);ctx.fillStyle=color;ctx.globalAlpha=.45;ctx.fill()});ctx.globalAlpha=1;
    const line=(pts,color,width)=>{ctx.beginPath();pts.forEach(([lng,lat],i)=>{const p=viewPoint(lng,lat);i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y)});ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.stroke()};line([[-78,9],[-74,0],[-72,-10],[-70,-20],[-72,-35],[-69,-48]],'#d8d4aa80',2);line([[77,34],[83,30],[88,28],[94,28],[100,28]],'#e0d6aa90',3);line([[10,46],[16,44],[21,43],[28,44]],'#ded1a280',2);line([[-63,2],[-60,-4],[-58,-8],[-55,-13]],'#81b9a071',2);ctx.restore();
    const labels=[['NORTH AMERICA',-105,50],['SOUTH AMERICA',-60,-22],['EUROPE',15,53],['AFRICA',20,2],['ASIA',88,49],['AUSTRALIA',135,-30],['PACIFIC OCEAN',-155,0],['ATLANTIC OCEAN',-33,15],['INDIAN OCEAN',73,-28]];ctx.save();ctx.textAlign='center';ctx.font=`500 ${Math.max(8,drawW/100)}px DM Mono, monospace`;labels.forEach(([t,lng,lat])=>{const p=viewPoint(lng,lat);ctx.fillStyle=t.includes('OCEAN')?'#9fc5ba72':'#243a3080';ctx.fillText(t,p.x,p.y)});ctx.restore();
    drawSettlements();drawCreatures();drawPlayers();
  }
  function drawSettlements(){state.settlements.forEach(s=>{const p=viewPoint(s.lng,s.lat),r=Math.min(5,2+s.size*.35);ctx.beginPath();ctx.arc(p.x,p.y,r+3,0,Math.PI*2);ctx.fillStyle='#e6bd7560';ctx.fill();ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fillStyle='#edc880';ctx.fill();ctx.strokeStyle='#654f2d';ctx.lineWidth=1;ctx.stroke()})}
  function drawCreatures(){state.creatures.forEach(c=>{const p=viewPoint(c.lng,c.lat),colors=['#d6e4c8','#a1dbbe','#e5d7a5','#a9d5d0','#c6d89a'];ctx.beginPath();ctx.arc(p.x,p.y,Math.max(1.5,1.4+Math.min(2,c.group/4)),0,Math.PI*2);ctx.fillStyle=colors[c.form%colors.length];ctx.globalAlpha=.72;ctx.fill();ctx.globalAlpha=1})}
  function drawPlayers(){state.players.filter(p=>p.alive).forEach(p=>{const at=viewPoint(p.lng,p.lat),selected=p.id===state.selectedPlayer,rad=selected?7:5;ctx.beginPath();ctx.arc(at.x,at.y,rad+5+(frame%60<30?1:0),0,Math.PI*2);ctx.fillStyle=p.color+'2b';ctx.fill();ctx.beginPath();ctx.arc(at.x,at.y,rad,0,Math.PI*2);ctx.fillStyle=p.color;ctx.fill();ctx.strokeStyle='#17362e';ctx.lineWidth=2;ctx.stroke();if(selected){ctx.fillStyle='#f1f5df';ctx.font='600 9px DM Sans, sans-serif';ctx.textAlign='left';ctx.fillText(p.name,at.x+10,at.y-8)}})}
  function render(){if(!drawW||!drawH)return;frame++;drawMap()}
  function setZoom(z){state.view.zoom=Math.max(1,Math.min(3.25,z));$('#zoomReadout').textContent=Math.round(state.view.zoom*100)+'%';render()}
  function resetView(){state.view={zoom:1,panX:0,panY:0};$('#zoomReadout').textContent='100%';render()}
  function onMapClick(ev){if(canvas.dataset.panned==='1')return;const r=canvas.getBoundingClientRect(),sx=ev.clientX-r.left,sy=ev.clientY-r.top;let target=null,dist=18;for(const p of state.players.filter(x=>x.alive)){const q=viewPoint(p.lng,p.lat),d=Math.hypot(q.x-sx,q.y-sy);if(d<dist){target=p;dist=d}}if(target){state.selectedPlayer=target.id;notify(`${target.name} selected`);updateUI();render();return}const px=(sx-drawW/2-state.view.panX)/state.view.zoom+drawW/2,py=(sy-drawH/2-state.view.panY)/state.view.zoom+drawH/2,lng=Math.max(-179,Math.min(179,px/drawW*360-180)),lat=Math.max(-82,Math.min(82,90-py/drawH*180)),player=activePlayer();if(!player)return;player.lng=lng;player.lat=lat;$('#mapCoordinate').textContent=`— ${coords(lat,lng)}`;$('#mapHint').textContent=`${player.name} moved to ${coords(lat,lng)}`;addEvent(`${player.name} set out`,`${player.name} began a journey at ${coords(lat,lng)}.`);updateUI();render();save();notify(`${player.name} travelled to ${coords(lat,lng)}`)}
  function pointerDown(ev){dragging={x:ev.clientX,y:ev.clientY,px:state.view.panX,py:state.view.panY,moved:false};canvas.setPointerCapture?.(ev.pointerId)}
  function pointerMove(ev){if(!dragging)return;const dx=ev.clientX-dragging.x,dy=ev.clientY-dragging.y;if(Math.hypot(dx,dy)>5)dragging.moved=true;if(dragging.moved){state.view.panX=dragging.px+dx;state.view.panY=dragging.py+dy;render()}}
  function pointerUp(){if(!dragging)return;const moved=dragging.moved;dragging=null;if(moved){canvas.dataset.panned='1';setTimeout(()=>delete canvas.dataset.panned,40)}}

  function tick(){
    if(!running)return;state.month++;state.simTicks++;if(state.month>=12){state.month=0;state.year++;yearlyTick()}
    const player=activePlayer();state.players.forEach(p=>{if(!p.alive)return;p.age+=1/12;p.health=Math.max(0,p.health-(p.age>75?.18:.012));if(p.age>=92||p.health<=0||Math.random()<.00035){die(p)}});
    // Autonomous populations migrate, forage, and change their surroundings on every world-month.
    state.creatures.forEach(c=>{c.lng+=c.dir*(.18+Math.random()*.16);c.lat+=(Math.random()-.5)*.3;if(c.lng>180)c.lng=-180;if(c.lng< -180)c.lng=180;c.lat=Math.max(-78,Math.min(78,c.lat));if(Math.random()<.003)c.form=Math.floor(Math.random()*forms.length)});
    if(state.simTicks%3===0){state.eco=Math.max(30,Math.min(98,state.eco+(Math.random()-.47)*.6));state.climate=Math.max(30,Math.min(94,state.climate+(Math.random()-.5)*.26));state.biodiversity=Math.max(30,Math.min(98,state.biodiversity+(Math.random()-.45)*.4));state.water=Math.max(35,Math.min(98,state.water+(Math.random()-.48)*.3));state.population*=1.00018}
    if(state.simTicks%12===0){state.settlements.forEach(s=>{s.population=Math.round(s.population*(1.004+Math.random()*.007));s.size=Math.min(5,s.size+(Math.random()<.42?1:0))});if(Math.random()<.42)npcAction()}
    render();updateUI();if(state.simTicks%3===0)save();
  }
  function yearlyTick(){
    state.era=Math.min(4,Math.floor((state.year-2046)/8));
    if(Math.random()<.62){const form=Math.floor(Math.random()*forms.length),where=regions[Math.floor(Math.random()*regions.length)],species=state.species[form%state.species.length];if(species){species.trend='MUTATING';const entry={year:state.year,month:'JAN',title:`A mutation takes hold`,text:`A new ${forms[form].name.toLowerCase()} lineage emerges near the ${where}.`} ;state.journal.unshift(entry);state.journal=state.journal.slice(0,60);updateJournal();$('#journalCount').textContent='1';notify(`Evolution observed: ${forms[form].name}`)}}
    if(Math.random()<.35){const c=state.creatures[Math.floor(Math.random()*state.creatures.length)];c.form=Math.floor(Math.random()*forms.length);c.group=Math.min(12,c.group+1);state.biodiversity=Math.min(98,state.biodiversity+1.4)}
    const p=activePlayer();if(p&&p.alive&&Math.random()<.3)addEvent('A season turns',`${regions[Math.floor(Math.random()*regions.length)]} enters a new season.`);
    updateEra();
  }
  function npcAction(){
    const actions=[
      ()=>{state.eco=Math.min(98,state.eco+1.5);const s=state.settlements[Math.floor(Math.random()*state.settlements.length)];addEvent('A forest takes root',`People near ${s.name} restored a stretch of native woodland.`)},
      ()=>{const s=state.settlements[Math.floor(Math.random()*state.settlements.length)];s.size=Math.min(5,s.size+1);s.population=Math.round(s.population*1.04);addEvent('A settlement grows',`${s.name} expanded its homes and shared waterworks.`)},
      ()=>{const c=state.creatures[Math.floor(Math.random()*state.creatures.length)];c.form=Math.floor(Math.random()*forms.length);state.biodiversity=Math.min(98,state.biodiversity+1);addEvent('A wild lineage diverges',`A population has adapted to its changing habitat.`)},
      ()=>{state.water=Math.min(98,state.water+1);state.eco=Math.min(98,state.eco+.7);addEvent('The river is restored','Communities worked together to bring a local watershed back to life.')}
    ];actions[Math.floor(Math.random()*actions.length)]();updateUI();
  }
  function die(p){
    if(!p.alive)return;p.alive=false;p.health=0;const deadForm=forms[p.form].name;addEvent(`${p.name} returned to the world`,`${p.name} lived to age ${Math.floor(p.age)} as ${deadForm}. A new life will begin at age 18.`);notify(`${p.name} has died — a new life is being born.`);
    setTimeout(()=>{p.alive=true;p.age=18;p.health=100;p.form=0;p.generations++;p.lat=Math.random()*100-50;p.lng=Math.random()*300-150;state.selectedPlayer=p.id;addEvent(`${p.name} is born again`,`A new human life begins at age 18 in ${regions[Math.floor(Math.random()*regions.length)]}.`);updateUI();render();save()},1400);updateUI();
  }
  function updateEra(){const labels=['EARLY AGRARIAN','CONNECTED CIVILIZATIONS','INDUSTRIAL AWAKENING','PLANETARY AGE','LIVING FUTURE'];$('#headerEra').textContent=labels[state.era]||labels[0];$('#worldName').textContent='GAIA-01';$('#headerDate').textContent=`${monthNames[state.month]} ${state.year}`}
  function playerLocationName(p){return regions.reduce((best,place,i)=>{const loc=state.settlements[i%state.settlements.length];const d=Math.hypot((p.lat-loc.lat),(p.lng-loc.lng)*Math.cos(p.lat*Math.PI/180));return !best||d<best.d?{name:place,d}:best},null).name}
  function renderPlayers(){
    $('#playerCount').textContent=`${state.players.filter(p=>p.alive).length} / 4`;$('#playerList').innerHTML=state.players.map((p,i)=>`<button class="player-card ${p.id===state.selectedPlayer?'selected':''}" data-player="${p.id}"><span class="player-avatar">${forms[p.form].icon}</span><span class="player-copy"><b>${p.name}${p.generations?` · Life ${p.generations+1}`:''}</b><small>${p.alive?`${forms[p.form].name} · age ${Math.floor(p.age)}`:'Rebirth in progress'}</small></span><i class="player-state" style="${p.alive?'':'background:#dfaa7e'}"></i></button>`).join('');
    $('#playerList').querySelectorAll('[data-player]').forEach(el=>el.addEventListener('click',()=>{state.selectedPlayer=Number(el.dataset.player);updateUI();render()}));
  }
  function renderProfile(){
    const p=activePlayer();if(!p){$('#profilePanel').innerHTML='<p class="small-note">Waiting for a new life…</p>';return}
    const loc=playerLocationName(p);$('#mapCoordinate').textContent=`— ${coords(p.lat,p.lng)}`;
    $('#profilePanel').innerHTML=`<div class="profile-head"><span class="profile-avatar">${forms[p.form].icon}</span><div class="profile-title"><h3>${p.name}</h3><span>${forms[p.form].kind==='tree'?'Sentient tree':forms[p.form].kind==='animal'?'Wild creature':forms[p.form].kind==='fungal'?'Fungal life':forms[p.form].kind==='bird'?'Avian life':'Human'} · ${p.alive?'Living':'Rebirthing'}</span></div><span class="life-tag">LIFE ${p.generations+1}</span></div><div class="profile-traits"><div class="trait"><span>Age</span><b>${Math.floor(p.age)} yrs</b></div><div class="trait"><span>Health</span><b>${Math.round(p.health)}%</b></div><div class="trait"><span>Memory</span><b>${p.generations?`${p.generations} lives`:'New'}</b></div></div><div class="profile-location"><span>⌖</span>${loc} <span>· ${coords(p.lat,p.lng)}</span></div>`;
  }
  function updateHealth(){const data=[['Ecosystem vitality',state.eco],['Climate resilience',state.climate],['Biodiversity',state.biodiversity],['Freshwater systems',state.water]];$('#healthList').innerHTML=data.map(([n,v])=>`<div class="health-row"><label>${n}</label><b>${Math.round(v)}%</b><div class="health-track"><i style="width:${v}%"></i></div></div>`).join('');$('#populationPill').textContent=`POPULATION ${fmtPopulation(state.population)}`;
    $('#speciesList').innerHTML=state.species.map(s=>`<div class="species-row"><span class="species-emoji">${s.icon}</span><span class="species-info"><b>${s.name}</b><small>WORLDWIDE · ${s.trend==='MUTATING'?'NEW VARIANT':s.trend}</small></span><span class="species-pop">${s.population}</span></div>`).join('');
  }
  function updateJournal(){const entries=state.journal||[];$('#journalList').innerHTML=entries.length?entries.map(e=>`<article class="journal-item"><span class="journal-date">${e.month||'JAN'} ${e.year}</span><h3>${e.title}</h3><p>${e.text}</p></article>`).join(''):'<p class="small-note">Nothing recorded yet. The world is waiting.</p>';$('#journalCount').textContent=Math.min(entries.length,99)}
  function updateUI(){updateEra();renderPlayers();renderProfile();updateHealth();$('#clockState').textContent=running?'RUNNING':'PAUSED';$('.clock-dot').style.opacity=running?'1':'.35';$('#playButton').textContent=running?'Ⅱ':'▶';$('#playButton').setAttribute('aria-label',running?'Pause simulation':'Resume simulation');$('#worldPulseSub').textContent=`Ecosystems are shifting across ${6+Math.floor((state.year-2046)/15)} continents`;$('#worldPulse').textContent=state.year>2052?'Civilization is evolving':'A world in motion'}

  function selectPanel(name){document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t.dataset.panel===name));['life','world','journal'].forEach(n=>$('#'+n+'Panel').classList.toggle('hidden',n!==name));if(name==='journal')$('#journalCount').textContent=state.journal.length}
  function action(name){const p=activePlayer();if(!p||!p.alive){notify('Wait for your next life to begin.');return}
    if(name==='adapt'){
      const old=forms[p.form].name;p.form=(p.form+1)%forms.length;const next=forms[p.form];state.biodiversity=Math.min(98,state.biodiversity+.7);addEvent(`${p.name} adapted`,`A guided mutation transformed ${p.name} from ${old} into ${next.name}.`);notify(`${p.name} evolved into ${next.name}.`)
    }else if(name==='cultivate'){
      state.eco=Math.min(98,state.eco+4);state.water=Math.min(98,state.water+2);state.biodiversity=Math.min(98,state.biodiversity+1);const c=state.creatures[Math.floor(Math.random()*state.creatures.length)];c.lat=p.lat+(Math.random()-.5)*4;c.lng=p.lng+(Math.random()-.5)*7;addEvent('A habitat renewed',`${p.name} helped restore a living habitat near ${playerLocationName(p)}.`);notify('A nearby ecosystem is recovering.')
    }else if(name==='settle'){
      const name=playerLocationName(p)+' Haven';state.settlements.push({name,lat:p.lat,lng:p.lng,size:1,population:750});state.eco=Math.max(30,state.eco-.6);state.population+=750;addEvent('A new settlement is founded',`${p.name} helped found ${name}, a new community on the map.`);notify(`${name} added to the world.`)
    }else if(name==='observe'){
      const c=state.creatures[Math.floor(Math.random()*state.creatures.length)],form=forms[c.form];addEvent('A discovery made',`${p.name} observed a ${form.name.toLowerCase()} population adapting to its habitat.`);notify(`Observation: ${form.name} · ${regions[Math.floor(Math.random()*regions.length)]}`)
    }
    updateUI();render();save();
  }

  canvas.addEventListener('pointerdown',pointerDown);canvas.addEventListener('pointermove',pointerMove);canvas.addEventListener('pointerup',pointerUp);canvas.addEventListener('pointercancel',pointerUp);canvas.addEventListener('click',ev=>{if(canvas.dataset.panned==='1')return;onMapClick(ev)});
  canvas.addEventListener('wheel',ev=>{ev.preventDefault();setZoom(state.view.zoom+(ev.deltaY<0?.15:-.15))},{passive:false});
  $('#zoomIn').addEventListener('click',()=>setZoom(state.view.zoom+.25));$('#zoomOut').addEventListener('click',()=>setZoom(state.view.zoom-.25));$('#centerButton').addEventListener('click',resetView);
  $('#playButton').addEventListener('click',()=>{running=!running;$('#clockState').textContent=running?'RUNNING':'PAUSED';updateUI()});
  document.querySelectorAll('.speed').forEach(b=>b.addEventListener('click',()=>{speed=Number(b.dataset.speed);document.querySelectorAll('.speed').forEach(x=>x.classList.toggle('active',x===b));clearInterval(ticker);ticker=setInterval(tick,1000/speed)}));
  $('#addPlayer').addEventListener('click',()=>{if(state.players.length>=4){notify('Your world already has four inhabitants.');return}const names=['Mira','Sol','Nova','Sage'],i=state.players.length;const p={id:Date.now(),name:names[i]||`Player ${i+1}`,form:0,age:18+Math.floor(Math.random()*12),health:100,lat:Math.random()*100-50,lng:Math.random()*300-150,selected:false,alive:true,color:colors[i],generations:0};state.players.push(p);state.selectedPlayer=p.id;addEvent(`${p.name} entered the world`,`A new player joined the shared world as a local inhabitant.`);updateUI();render();save();notify(`${p.name} joined Gaia-01.`)});
  document.querySelectorAll('.action-card').forEach(b=>b.addEventListener('click',()=>action(b.dataset.action)));
  document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>selectPanel(b.dataset.panel)));
  $('#saveButton').addEventListener('click',()=>save(true));$('#clearJournal').addEventListener('click',()=>{state.journal=[];updateJournal();notify('Journal entries cleared.');save()});
  $('#calloutInfo').addEventListener('click',()=>$('#modalBackdrop').classList.remove('hidden'));$('#modalClose').addEventListener('click',()=>$('#modalBackdrop').classList.add('hidden'));$('#modalDone').addEventListener('click',()=>$('#modalBackdrop').classList.add('hidden'));$('#modalBackdrop').addEventListener('click',e=>{if(e.target.id==='modalBackdrop')e.currentTarget.classList.add('hidden')});
  $('#layerButton').addEventListener('click',()=>{currentLayer=(currentLayer+1)%3;const names=['Biomes','Life','Terrain'];$('#layerLabel').textContent=names[currentLayer];$('#worldPulse').textContent=currentLayer===1?'Wildlife migration paths':currentLayer===2?'Relief & water systems':'A world in motion';notify(`${names[currentLayer]} layer selected.`)});
  window.addEventListener('resize',resize);window.addEventListener('beforeunload',()=>save());
  // Time passes while the world is closed, capped to five simulated years per return.
  const elapsed=Math.min(365*5,Math.floor((Date.now()-(state.lastSaved||Date.now()))/86400000));if(elapsed>0){state.year+=elapsed;state.population*=Math.pow(1.001,elapsed);addEvent('The world kept turning',`While you were away, ${elapsed} days passed and life continued across Gaia-01.`)}
  updateUI();updateJournal();resize();ticker=setInterval(tick,1000/speed);setInterval(()=>{frame++;render()},120);setInterval(()=>save(),15000);
})();
