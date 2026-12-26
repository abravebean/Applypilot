{
const $=i=>document.getElementById(i),room=$('room'),win=$('win'),flat=$('flat'),tags=$('tags'),cv=$('c');
// the plain page in index.html holds every fact; the desk's windows show the same words
const keys=['projects','bugs','work','contact'],part=k=>flat.querySelector(`[data-k=${k}]`);
const BUGS=[...part('bugs').querySelectorAll('li')].map(l=>[l.textContent,l.dataset.want]);
const name=k=>part(k).querySelector('h2').textContent;
const facts=k=>k==='bugs'?`<h2>${BUGS[bug][0]}</h2><div class="item"><p>${BUGS[bug][1]}</p></div><p class="note">Bug ${bug+1} of ${BUGS.length} I planted on purpose in my practice bank, which I tested by hand. An AI-written test caught this one.</p><button type="button" class="key" id="next">Next bug</button>`:part(k).querySelector('.facts').innerHTML;
let open=null,bug=0,view={go(){},wake(){},sleep(){},lamp(){}};
// a quiet click, silent until the visitor turns sound on
let ears=null;
const tick=(f=1500)=>{if(!ears)return;const t=ears.currentTime,o=ears.createOscillator(),g=ears.createGain();o.type='triangle';o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(f/4,t+.035);g.gain.setValueAtTime(.07,t);g.gain.exponentialRampToValueAtTime(.0001,t+.05);o.connect(g).connect(ears.destination);o.start(t);o.stop(t+.06)};
$('sound').addEventListener('click',()=>{if(ears){ears.close();ears=null}else{const A=window.AudioContext||window.webkitAudioContext;if(A)ears=new A();tick()}
 const on=!!ears;$('sound').setAttribute('aria-pressed',on);$('sound').title=on?'Turn click sounds off':'Turn click sounds on'});
$('lampkey').addEventListener('click',()=>view.lamp());

// ---------- windows, buttons and the simple version ----------
tags.innerHTML=keys.map(k=>`<button type="button" class="tag" data-k="${k}">${name(k)}</button>`).join('');
tags.hidden=true;
const cross='<svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M2 2l10 10M12 2L2 12"/></svg>';
const paint=()=>{win.innerHTML=`<div class="top"><span>${name(open)}</span><button type="button" class="x" aria-label="Close">${cross}</button></div><div class="body">${facts(open)}</div>`};
// Projects open on the computer itself: a small old desktop with little windows
const os=$('os'),items=()=>[...part('projects').querySelectorAll('.item')].map(i=>i.outerHTML),aside=part('projects').querySelector('.note').outerHTML;
const APPS=[['ApplyPilot',()=>items()[0]+aside],['Practice bank',()=>items()[1]+aside],['Work',()=>facts('work')]];
let stack=5;
const app=(i,focus=true)=>{let w=os.querySelector(`[data-app="${i}"]`);
 if(!w){w=document.createElement('section');w.className='win app';w.dataset.app=i;w.tabIndex=-1;w.setAttribute('aria-label',APPS[i][0]);w.innerHTML=`<div class="top"><span>${APPS[i][0]}</span><button type="button" class="x" aria-label="Close ${APPS[i][0]}">${cross}</button></div><div class="body">${APPS[i][1]()}</div>`;w.style.left=[0,30,14][i]+'%';w.style.top=[4,22,10][i]+'%';os.querySelector('.stage').append(w)}
 w.style.zIndex=++stack;if(focus)w.focus({preventScroll:true})};
const power=()=>{os.innerHTML=`<div class="menu"><b>Kevin's computer</b><span>${new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}</span></div><div class="icons">${APPS.map((a,i)=>`<button type="button" data-open="${i}"><svg width="34" height="30" viewBox="0 0 34 30" aria-hidden="true"><path d="M2 5h11l3 4h16v18H2z" fill="#ffc861" stroke="#16121c" stroke-width="2"/><path d="M2 13h30" stroke="#16121c" stroke-width="2"/></svg>${a[0]}</button>`).join('')}</div><div class="stage"></div>`;if(os.clientWidth>700)app(1,false);app(0)};
os.addEventListener('click',e=>{const o=e.target.closest('[data-open]'),x=e.target.closest('.x');if(o){tick();app(+o.dataset.open)}else if(x){tick(1000);const i=x.closest('.app').dataset.app;x.closest('.app').remove();os.querySelector(`[data-open="${i}"]`).focus()}});
os.addEventListener('pointerdown',e=>{const w=e.target.closest('.app');if(!w)return;w.style.zIndex=++stack;const h=e.target.closest('.top');if(!h||e.target.closest('.x')||os.clientWidth<=700)return;
 const S=w.parentNode.getBoundingClientRect(),b=w.getBoundingClientRect(),dx=e.clientX-b.left,dy=e.clientY-b.top,mv=q=>{w.style.left=Math.max(0,Math.min(S.width-b.width,q.clientX-S.left-dx))+'px';w.style.top=Math.max(0,Math.min(S.height-60,q.clientY-S.top-dy))+'px'},up=()=>{removeEventListener('pointermove',mv);removeEventListener('pointerup',up);removeEventListener('pointercancel',up)};
 addEventListener('pointermove',mv);addEventListener('pointerup',up);addEventListener('pointercancel',up);e.preventDefault()});
const show=k=>{
 const was=open;open=k;if(k||was)tick(k?1500:1000);$('tip').hidden=true;room.classList.toggle('away',!!k);const inside=k==='projects';win.hidden=!k||inside;os.hidden=!inside;$('back').hidden=!k;$('hint').hidden=!!k;
 if(inside)power();
 else if(k){paint();win.style.animation='none';void win.offsetWidth;win.style.animation='';win.focus({preventScroll:true})}
 else if(was)tags.querySelector(`[data-k=${was}]`).focus({preventScroll:true});
 view.go(k)};
tags.addEventListener('click',e=>{const b=e.target.closest('button');if(b)show(b.dataset.k)});
win.addEventListener('click',e=>{if(e.target.closest('.x'))show(null);else if(e.target.id==='next'){bug=(bug+1)%BUGS.length;tick();paint();$('next').focus();view.wake()}});
$('back').addEventListener('click',()=>show(null));
addEventListener('keydown',e=>{if(e.key==='Escape'&&open)show(null)});
const html=document.documentElement;let asked=false,failed=false;
const plain=on=>{
 if(on&&open)show(null);
 html.classList.toggle('desk',!on);$('desk').hidden=failed;scrollTo(0,0);
 if(on)view.sleep();else view.wake()};
const fail=()=>{failed=true;plain(true)};
$('desk').addEventListener('click',()=>{asked=true;plain(false);$('lite').focus()});
$('lite').addEventListener('click',()=>{plain(true);$('desk').focus()});

// ---------- the desk ----------
const start=()=>{
const T=THREE,V3=(...a)=>new T.Vector3(...a),calm=matchMedia('(prefers-reduced-motion:reduce)').matches,PI=Math.PI;
const R=new T.WebGLRenderer({canvas:cv,antialias:true,powerPreference:'high-performance'});
R.setPixelRatio(Math.min(devicePixelRatio||1,1.5));R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=1.1;
R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;R.shadowMap.autoUpdate=false;
const S=new T.Scene();S.background=new T.Color('#0c0a12');
const cam=new T.PerspectiveCamera(34,1,.1,60);
const mat=(color,rough=.6,o={})=>new T.MeshStandardMaterial({color,roughness:rough,...o});
const gloss=(color,o={})=>new T.MeshPhysicalMaterial({color,roughness:.35,clearcoat:.7,clearcoatRoughness:.25,...o});
const put=(g,m,x=0,y=0,z=0,to=S,shade=true)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=shade;to.add(o);return o};
const paper=(w,h,draw)=>{const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t};
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const round=(w,h,d,r=.08,b=.03)=>{const s=new T.Shape(),x=w/2-b,y=h/2-b;r=Math.min(r,x,y);s.moveTo(-x+r,-y);s.lineTo(x-r,-y);s.quadraticCurveTo(x,-y,x,-y+r);s.lineTo(x,y-r);s.quadraticCurveTo(x,y,x-r,y);s.lineTo(-x+r,y);s.quadraticCurveTo(-x,y,-x,y-r);s.lineTo(-x,-y+r);s.quadraticCurveTo(-x,-y,-x+r,-y);const g=new T.ExtrudeGeometry(s,{depth:d-2*b,bevelSize:b,bevelThickness:b,bevelSegments:4,curveSegments:8});g.translate(0,0,-(d-2*b)/2);return g};
const tube=(pts,r,m,to,n=40)=>put(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p))),n,r,12),m,0,0,0,to);

// soft light for shiny things to reflect
{const st=new T.Scene();st.background=new T.Color('#0d0b14');
 for(const [x,y,z,w,h,c,p] of [[-6,5,2,4,3,'#ffb466',7],[6,4,-3,4,5,'#6f8fe0',2.2],[0,8,3,6,2,'#ffd9a8',1.6]]){const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(p),side:T.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,0,0);st.add(m)}
 S.environment=new T.PMREMGenerator(R).fromScene(st,.04).texture}

// wall and desk
const wall=paper(512,512,(g,w,h)=>{g.fillStyle='#54496b';g.fillRect(0,0,w,h);for(let i=0;i<9000;i++){g.fillStyle=rnd()<.5?'#ffffff07':'#0000000d';g.fillRect(rnd()*w,rnd()*h,1+rnd()*3,1+rnd()*3)}});
wall.wrapS=wall.wrapT=T.RepeatWrapping;wall.repeat.set(5,4);
put(new T.PlaneGeometry(26,20),mat('#ffffff',.95,{map:wall}),0,4,-2.3).castShadow=false;
const wood=paper(2048,1024,(g,w,h)=>{g.fillStyle='#9a5a30';g.fillRect(0,0,w,h);
 for(let p=0;p<4;p++){const y0=p*h/4;g.fillStyle=['#8e5029','#a5643a','#965732','#8a4c28'][p];g.fillRect(0,y0,w,h/4);
  for(let i=0;i<120;i++){let y=y0+rnd()*h/4;g.strokeStyle=rnd()<.6?`rgba(58,26,10,${.05+rnd()*.2})`:`rgba(230,165,110,${rnd()*.13})`;g.lineWidth=.6+rnd()*2.6;g.beginPath();g.moveTo(0,y);const a=rnd()*10,f=rnd()*6;for(let x=0;x<=w;x+=32)g.lineTo(x,Math.max(y0+2,Math.min(y0+h/4-2,y+Math.sin(x/w*PI*2+f)*a)));g.stroke()}
  g.fillStyle='#2c1307';g.fillRect(0,y0,w,2.5)}});
const top=put(round(15,.26,5.7,.02,.05),mat('#ffffff',.42,{envMapIntensity:.7}),0,-.13,.75);
{const q=top.geometry.attributes.position,u=top.geometry.attributes.uv;for(let i=0;i<q.count;i++)u.setXY(i,(q.getX(i)+7.5)/15,(q.getZ(i)+2.85+q.getY(i))/5.7);top.material.map=wood}
const under=mat('#4b2814',.7);put(new T.BoxGeometry(14.6,6,.2),under,0,-3.2,3.1);
for(const x of [-1.7,1.7]){put(round(3,1.05,.14,.05),mat('#6b3b1e',.55),x,-.95,3.22);put(new T.SphereGeometry(.1,20,14),gloss('#c99346',{metalness:.9}),x,-.95,3.36)}

// the window: day, dusk or night by the visitor's clock, with snow in winter and rain the rest of the year
const pane=new T.Group();pane.position.set(2.75,3.35,-2.24);S.add(pane);
const now=()=>{const h=new Date().getHours();return h>=8&&h<17?'day':h>=6&&h<20?'dusk':'night'},snow=[11,0,1].includes(new Date().getMonth());
const SKY={night:['#0c1330','#2a3468','#80618c','#39406f','#232848','#12152b'],dusk:['#2f3568','#b0637f','#ffb27c','#6d5580','#46395f','#271f3c'],dawn:['#5b7fb8','#f0a58c','#ffd9a0','#a97f95','#7d5f7f','#4d4262'],day:['#7fb0dc','#b4d2ea','#e6eef0','#a9bfd4','#8299b4','#5f748f']};
let hour=now();
const sky=paper(768,900,()=>{}),drawSky=()=>{seed=77;const g=sky.image.getContext('2d'),W=1024,H=1200,c=SKY[hour],dark=hour!=='day'&&hour!=='dawn';g.setTransform(.75,0,0,.75,0,0);
 const l=g.createLinearGradient(0,0,0,H);l.addColorStop(0,c[0]);l.addColorStop(.6,c[1]);l.addColorStop(1,c[2]);g.fillStyle=l;g.fillRect(0,0,W,H);
 if(hour==='night')for(let i=0;i<150;i++){g.fillStyle=`rgba(255,255,255,${.15+rnd()*.6})`;g.beginPath();g.arc(rnd()*W,rnd()*H*.55,.6+rnd()*1.7,0,7);g.fill()}
 const mx=330,my=hour==='dusk'||hour==='dawn'?560:230,m=g.createRadialGradient(mx,my,20,mx,my,230);m.addColorStop(0,dark?'#fff3d055':'#ffffffaa');m.addColorStop(1,'#fff3d000');g.fillStyle=m;g.fillRect(0,0,W,H);g.fillStyle=hour==='dusk'||hour==='dawn'?'#ffe2a8':dark?'#fdf0cf':'#fffbe8';g.beginPath();g.arc(mx,my,52,0,7);g.fill();
 [[c[3],.5,60],[c[4],.62,80],[c[5],.74,104]].forEach(([k,f,b],l)=>{for(let x=-20;x<W;){const bw=b*(.6+rnd()*.8),y=H*(f+rnd()*.17);g.fillStyle=k;g.fillRect(x,y,bw,H);if(rnd()<.25)g.fillRect(x+bw/2-2,y-40,4,40);
  for(let a=x+9;a<x+bw-11;a+=15)for(let q=y+14;q<H;q+=21)if(rnd()<.17+l*.09){g.fillStyle=!dark?'#ffffff40':rnd()<.75?`rgba(255,205,125,${.35+l*.25})`:`rgba(170,205,255,${.3+l*.2})`;g.fillRect(a,q,7,10)}x+=bw+rnd()*6}});
 g.fillStyle=dark?'#0a0c1a':'#4a5568';g.fillRect(0,1010,W,46);g.fillRect(0,1000,W,4);for(let x=40;x<W;x+=170){g.fillRect(x,1056,16,160);g.fillRect(x+60,966,3,40);if(dark){g.fillStyle='#ffdf9a';g.fillRect(x+55,962,13,5);g.fillStyle='#0a0c1a'}}sky.needsUpdate=true};
put(new T.PlaneGeometry(3.3,4.1),new T.MeshBasicMaterial({map:sky}),0,0,0,pane,false);
{const f=mat('#d8cbb8',.55);
 for(const [a,b,x,y] of [[3.76,.24,0,2.12],[3.76,.24,0,-2.12],[.24,4.2,-1.76,0],[.24,4.2,1.76,0],[.11,4.1,0,0],[3.3,.11,0,.35]])put(round(a,b,.2,.02,.02),f,x,y,.1,pane);
 put(round(4.1,.13,.5,.02,.03),f,0,-2.3,.2,pane)}
const DROPS=snow?90:60,drops=Array.from({length:DROPS},()=>[rnd()*3.2-1.6,rnd()*4-2,.6+rnd()*.8,rnd()*6]),dropAt=new T.BufferAttribute(new Float32Array(DROPS*(snow?3:6)),3),dropG=new T.BufferGeometry().setAttribute('position',dropAt);
const fallen=s=>{drops.forEach(([x,y,v,a],i)=>{const q=((y+2-s*v*(snow?.22:2.6))%4+4)%4-2;if(snow)dropAt.setXYZ(i,Math.max(-1.62,Math.min(1.62,x+Math.sin(s*.5+a)*.09)),q,.03);else{dropAt.setXYZ(i*2,x,q,.03);dropAt.setXYZ(i*2+1,x-.012,Math.min(2,q+.17),.03)}});dropAt.needsUpdate=true};

// things to pick
const thing={};const group=(k,x,z,ry=0)=>{const o=new T.Group();o.position.set(x,0,z);o.rotation.y=ry;S.add(o);if(k){thing[k]=o;o.userData.k=k}return o};

// computer: my own beige box with an amber screen
const pc=group('projects',-.5,-.55,.1),beige=gloss('#d9ccb0',{roughness:.5,clearcoat:.25}),beige2=mat('#b8aa8d',.6),coal=mat('#1b1720',.5);
put(round(3,.66,2.3,.07,.05),beige,0,.35,0,pc);put(new T.CylinderGeometry(.62,.75,.16,40),beige2,0,.74,0,pc);
put(round(2.55,2.12,.62,.16,.07),beige,0,1.88,.62,pc);
{const b=put(round(2.2,1.8,1.5,.2,.1),beige2,0,1.86,-.2,pc);b.scale.z=1}
put(round(2.12,1.62,.1,.12,.03),coal,0,1.97,.92,pc);
for(let i=0;i<7;i++)put(new T.BoxGeometry(.05,.3,.02),coal,-1.25+i*.11,.36,1.145,pc,false);
for(const y of [.47,.25]){put(round(1.02,.13,.04,.02,.01),beige2,.72,y,1.15,pc);put(new T.BoxGeometry(.8,.035,.02),coal,.72,y,1.175,pc,false)}
put(new T.SphereGeometry(.035,14,10),new T.MeshBasicMaterial({color:'#8dff9a'}),-.2,.36,1.16,pc,false);
put(new T.CylinderGeometry(.065,.065,.05,24),beige2,1.02,.98,.95,pc).rotation.x=PI/2;
let crt;const screen=paper(1024,768,()=>{});crt=screen.image.getContext('2d');
const LOG=['manual tests: me','automated: AI','','> run tests','','APPLYPILOT','  700+ tests passed','','PRACTICE BANK','  20 of 20 bugs caught','> '];
const ALL=LOG.join('\n').length;let shown=-1;
const hello=q=>{const key=-2-Math.round(q*30);if(key===shown)return;shown=key;const g=crt;g.fillStyle='#1a0d04';g.fillRect(0,0,1024,768);g.save();g.textAlign='center';g.textBaseline='middle';g.globalAlpha=q;g.shadowColor='#ff9a1f';g.shadowBlur=20+q*60;g.fillStyle='#ffe2ac';g.font='800 150px Archivo,Arial,sans-serif';g.fillText('KEVIN TRAN',512,384,900);g.fillText('KEVIN TRAN',512,384,900);g.restore();g.fillStyle='#00000030';for(let i=0;i<768;i+=6)g.fillRect(0,i,1024,2);screen.needsUpdate=true};
const CHECKS=BUGS.map(b=>b[1]);
const checks=n=>{const key=1e6+n;if(key===shown)return;shown=key;const g=crt;g.fillStyle='#07140b';g.fillRect(0,0,1024,768);g.textBaseline='top';g.font='600 34px "IBM Plex Mono",monospace';g.shadowBlur=12;g.shadowColor='#38ff7a';g.fillStyle='#d9ffe4';g.fillText('PRACTICE BANK TESTS',80,66);
 for(let i=Math.max(0,n-9);i<n;i++){const y=132+(i-Math.max(0,n-9))*58;g.fillStyle='#49f58a';g.lineWidth=6;g.strokeStyle='#49f58a';g.beginPath();g.moveTo(82,y+18);g.lineTo(94,y+30);g.lineTo(116,y+4);g.stroke();g.fillText(CHECKS[i%CHECKS.length].slice(0,40),138,y,810)}
 g.shadowBlur=0;g.fillStyle='#00000030';for(let i=0;i<768;i+=6)g.fillRect(0,i,1024,2);screen.needsUpdate=true};
const type=(n,blink)=>{const key=n*2+blink;if(key===shown)return;shown=key;const g=crt,b=g.createRadialGradient(512,384,80,512,384,680);b.addColorStop(0,'#3a2206');b.addColorStop(1,'#140a03');g.fillStyle=b;g.fillRect(0,0,1024,768);
 g.font='600 54px "IBM Plex Mono",monospace';g.textBaseline='top';g.shadowColor='#ff9a1f';g.shadowBlur=20;let left=n,x=90,y=78;
 for(const l of LOG){const s=l.slice(0,Math.max(0,left));g.fillStyle=l[0]===' '||l[0]==='>'?'#ffb648':'#ffe2ac';g.fillText(s,90,y);if(left>=0&&left<=l.length){x=90+g.measureText(s).width;if(blink)g.fillRect(x+4,y+2,28,50)}left-=l.length+1;if(left<0)break;y+=58}
 g.shadowBlur=0;g.fillStyle='#00000030';for(let i=0;i<768;i+=6)g.fillRect(0,i,1024,2);screen.needsUpdate=true};
{const g=new T.PlaneGeometry(1.9,1.42,24,18),p=g.attributes.position;for(let i=0;i<p.count;i++)p.setZ(i,.07*(1-(p.getX(i)/.95)**2*.5-(p.getY(i)/.71)**2*.5));g.computeVertexNormals();
 put(g,new T.MeshBasicMaterial({map:screen,toneMapped:false}),0,1.97,.985,pc,false);
 put(g,new T.MeshPhysicalMaterial({color:'#000',transparent:true,opacity:.12,roughness:.08,clearcoat:1}),0,1.97,.995,pc,false)}
const kb=new T.Group();kb.position.set(0,0,1.85);pc.add(kb);put(round(2.5,.15,.92,.05,.04),beige,0,.1,0,kb).rotation.x=.06;
{const n=[14,14,13,12],k=new T.InstancedMesh(round(.145,.09,.15,.02,.018),mat('#efe6d2',.6),54),m=new T.Matrix4();let i=0;n.forEach((c,r)=>{for(let q=0;q<c;q++)k.setMatrixAt(i++,m.makeTranslation(-1.11+r*.03+q*.17,.205-r*.011,-.3+r*.17))});k.setMatrixAt(i++,m.makeTranslation(0,-9,0));k.castShadow=k.receiveShadow=true;kb.add(k);put(round(1.1,.09,.13,.02,.018),mat('#efe6d2',.6),0,.155,.375,kb)}

// the beetle under glass
let glass,knob;
const jar=group('bugs',2.35,-.55),walnut=gloss('#5b3018',{roughness:.4});
put(new T.CylinderGeometry(.86,.94,.2,64),walnut,0,.1,0,jar);put(new T.CylinderGeometry(.79,.84,.07,64),walnut,0,.23,0,jar);
{const q=[];for(let i=0;i<=24;i++){const a=i/24*PI/2;q.push(new T.Vector2(Math.cos(a)*.73,1.42+Math.sin(a)*.73))}q.unshift(new T.Vector2(.73,.26));
 glass=put(new T.LatheGeometry(q.reverse(),72),new T.MeshPhysicalMaterial({color:'#dfeaff',transparent:true,opacity:.13,roughness:.02,clearcoat:1,side:T.DoubleSide,depthWrite:false,envMapIntensity:2.6}),0,0,0,jar,false);glass.renderOrder=5;
 knob=put(new T.SphereGeometry(.09,24,18),gloss('#d9a24a',{metalness:.9,roughness:.2}),0,2.22,0,jar)}
const beetle=new T.Group();beetle.position.set(0,1.12,0);beetle.rotation.x=1.12;beetle.scale.setScalar(.235);jar.add(beetle);
tube([[0,.2,-.12],[0,.7,-.14],[0,1.02,-.06]],.018,gloss('#d9a24a',{metalness:.9}),jar,12);
const doors=[];
{const shell=new T.MeshPhysicalMaterial({color:'#0aa594',metalness:.62,roughness:.22,clearcoat:1,clearcoatRoughness:.06,iridescence:1,iridescenceIOR:1.7,iridescenceThicknessRange:[180,420],side:T.DoubleSide,envMapIntensity:2.6}),neck=shell.clone();neck.color.set('#0b6f8c');
 const dark=gloss('#1d1a30',{metalness:.3,envMapIntensity:1.6});
 const plate=(U,V,f)=>{const p=[],ix=[];for(let j=0;j<=V;j++)for(let i=0;i<=U;i++)p.push(...f(i/U,j/V));for(let j=0;j<V;j++)for(let i=0;i<U;i++){const q=j*(U+1)+i;ix.push(q,q+U+1,q+1,q+1,q+U+1,q+U+2)}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals();return g};
 for(const s of [1,-1]){const o=new T.Group();o.position.z=-.72;put(plate(40,36,(u,v)=>{const e=Math.sqrt(Math.max(0,1-v**3.1)),w=1.16*e*(.9+.16*Math.sin(PI*Math.min(1,v*1.25))),h=.98*e*(.8+.2*Math.sin(PI*Math.min(1,v*1.3+.1))),t=.02+u*1.82,r=1-.014*Math.pow(Math.abs(Math.cos(u*PI*7)),8)*(1-v);return[s*Math.sin(t)*w*r,Math.cos(t)*h*r,v*2.75]}),shell,0,0,0,o);beetle.add(o);doors.push(o)}
 put(plate(40,18,(u,v)=>{const t=(u-.5)*3.5,w=.6+.5*Math.sin(v*PI*.56),h=.5+.36*Math.sin(v*PI*.55);return[Math.sin(t)*w,Math.cos(t)*h,-1.6+v*.92]}),neck,0,0,0,beetle);
 const ball=(x,y,z,a,b,c)=>put(new T.SphereGeometry(1,28,20),dark,x,y,z,beetle).scale.set(a,b,c);
 ball(0,-.06,.32,.94,.5,1.62);ball(0,-.04,-1.1,.82,.52,.62);ball(0,.04,-1.82,.5,.38,.46);
 for(const s of [1,-1]){ball(s*.42,.12,-1.92,.15,.15,.15);tube([[s*.2,.02,-2.12],[s*.46,.04,-2.42],[s*.42,.08,-2.78],[s*.14,.1,-2.98]],.07,dark,beetle);tube([[s*.34,.16,-2.1],[s*.72,.4,-2.5],[s*1.22,.42,-2.72],[s*1.62,.3,-2.62]],.045,dark,beetle);
  for(const [z,x1,z1,x2,z2] of [[-1.15,1.5,-1.62,2.02,-2.3],[-.3,1.75,-.3,2.42,.12],[.55,1.6,1.15,2.16,2.1]]){tube([[s*.6,-.16,z],[s*1.08,.12,z+(z1-z)*.5],[s*x1,.24,z1]],.12,dark,beetle,16);ball(s*x1,.24,z1,.13,.13,.13);tube([[s*x1,.24,z1],[s*(x1+x2)/2,-.02,(z1+z2)/2],[s*x2,-.36,z2]],.06,dark,beetle,16)}}}

const net=put(new T.SphereGeometry(3.4,10,8),new T.MeshBasicMaterial({visible:false}),0,0,0,beetle,false);net.scale.setScalar(.01);
// clipboard with a page of work
const clip=group('work',-2.75,1.35,.28);
put(round(1.5,1.98,.07,.08,.02),gloss('#7a4522',{roughness:.55}),0,.04,0,clip).rotation.x=-PI/2;
const sheet=paper(640,840,(g,w,h)=>{g.fillStyle='#fbf5e6';g.fillRect(0,0,w,h);g.fillStyle='#1c1722';g.font='800 74px Archivo,Arial,sans-serif';g.fillText('Kevin Tran',56,160);g.fillStyle='#b4561c';g.font='700 34px Archivo,Arial,sans-serif';g.fillText('QA Analyst',58,212);
 for(let b=0;b<3;b++){const y=280+b*180;g.fillStyle='#1c1722';g.fillRect(58,y,230+b*34,18);g.fillStyle='#9d93a0';for(let l=0;l<3;l++)g.fillRect(58,y+42+l*32,[500,460,330][l]-b*22,9)}});
const page=put(new T.PlaneGeometry(1.32,1.73),mat('#ffffff',.85,{map:sheet}),0,.083,.05,clip);page.rotation.x=-PI/2;page.castShadow=false;
put(round(.62,.2,.08,.05,.02),gloss('#c4b9a6',{metalness:.9,roughness:.3}),0,.13,-.86,clip).rotation.x=-PI/2;

// red telephone
const tel=group('contact',2.45,1.35,-.32),red=gloss('#c9261d',{roughness:.28,clearcoat:1,clearcoatRoughness:.08});
{const s=new T.Shape();s.moveTo(-.62,0);s.lineTo(.68,0);s.quadraticCurveTo(.74,.14,.6,.24);s.lineTo(.02,.66);s.lineTo(-.5,.66);s.quadraticCurveTo(-.62,.4,-.62,0);
 const g=new T.ExtrudeGeometry(s,{depth:1.1,bevelSize:.05,bevelThickness:.06,bevelSegments:5,curveSegments:14});g.translate(0,.05,-.55);put(g,red,0,0,0,tel).rotation.y=-PI/2;
 const d=new T.Group();d.position.set(0,.555,.35);d.rotation.x=.63;tel.add(d);
 put(new T.CylinderGeometry(.4,.42,.05,48),mat('#f3ead6',.5),0,.0,0,d);put(new T.TorusGeometry(.29,.075,14,48),red,0,.05,0,d).rotation.x=PI/2;
 for(let i=0;i<10;i++){const a=.5+i*.53;put(new T.CylinderGeometry(.052,.052,.02,18),mat('#fff6e2',.5),Math.cos(a)*.29,.125,Math.sin(a)*.29,d,false)}
 put(new T.CylinderGeometry(.13,.13,.05,28),mat('#f3ead6',.5),0,.06,0,d);
 for(const x of [-.36,.36])put(round(.16,.2,.34,.04,.03),red,x,.8,-.2,tel);
 tube([[-.74,.98,-.2],[-.5,1.1,-.2],[0,1.14,-.2],[.5,1.1,-.2],[.74,.98,-.2]],.115,red,tel);
 for(const x of [-.76,.76]){put(new T.CylinderGeometry(.2,.24,.2,32),red,x,.92,-.2,tel);put(new T.SphereGeometry(.2,28,14,0,PI*2,0,PI/2),red,x,1.02,-.2,tel).scale.y=.6}
 const c=[];for(let i=0;i<=130;i++){const t=i/130,a=t*PI*26;c.push([-.86-Math.sin(t*PI)*.3+Math.cos(a)*.06,.82-t*.72+Math.sin(a)*.02,-.2+t*.1+Math.sin(a)*.06])}tube(c,.02,red,tel,420)}

tel.scale.setScalar(.82);
// lamp, mug, sign
const lamp=group('lamp',-2.75,-.95),brass=gloss('#d9a24a',{metalness:.95,roughness:.25});
put(new T.CylinderGeometry(.5,.55,.1,48),brass,0,.05,0,lamp);tube([[0,.05,0],[0,1.1,-.05],[.05,2.1,-.05],[.35,2.6,0],[.7,2.62,.1]],.045,brass,lamp);
const hood=new T.Group();hood.position.set(.78,2.42,.12);hood.rotation.set(.18,0,.3);lamp.add(hood);
put(new T.LatheGeometry([[.1,.32],[.16,.3],[.24,.18],[.5,-.16],[.56,-.24]].map(p=>new T.Vector2(...p)),56),new T.MeshPhysicalMaterial({color:'#17604f',roughness:.25,clearcoat:1,side:T.DoubleSide}),0,0,0,hood,false);
const bulb=put(new T.SphereGeometry(.16,24,18),new T.MeshBasicMaterial({color:'#ffe6b8',toneMapped:false}),0,-.08,0,hood,false);
// books under the lamp
const books=group('books',-2.75,-.95);
[[1.62,1.22,.15,'#8c2f39',.1],[1.5,1.14,.13,'#2f5d62',-.12],[1.4,1.08,.12,'#d99a3d',.05]].reduce((y,[w,d,h,c,a])=>{const b=new T.Group();b.position.y=y;b.rotation.y=a;books.add(b);const k=mat(c,.6);
 put(round(w,d,.025,.03,.01),k,0,.0125,0,b).rotation.x=-PI/2;put(round(w,d,.025,.03,.01),k,0,h-.0125,0,b).rotation.x=-PI/2;put(new T.BoxGeometry(w-.02,h-.02,.03),k,0,h/2,-d/2+.02,b);put(new T.BoxGeometry(w-.1,h-.05,d-.08),mat('#f1e6cf',.9),0,h/2,.0,b);return y+h},0);
// a plant
const plant=group('plant',4.6,-1.1),pot=gloss('#c4643c',{roughness:.6,clearcoat:.15});
put(new T.LatheGeometry([[0,0],[.26,0],[.36,.46],[.41,.46],[.41,.58],[.34,.58],[.32,.48],[0,.48]].map(p=>new T.Vector2(...p)),36),pot,0,0,0,plant);put(new T.CircleGeometry(.33,24),mat('#2a1a12',1),0,.5,0,plant,false).rotation.x=-PI/2;
{const g=new T.PlaneGeometry(.3,1,4,10),q=g.attributes.position;for(let i=0;i<q.count;i++){const u=q.getY(i)+.5,x=q.getX(i)*Math.pow(Math.sin(PI*Math.min(1,.06+u*.94)),.75);q.setXYZ(i,x,u,-u*u*.42+Math.abs(x)*.35)}g.computeVertexNormals();
 const L=17,leaf=new T.InstancedMesh(g,mat('#4c9a5c',.5,{side:T.DoubleSide}),L),o=new T.Object3D(),c=new T.Color();for(let i=0;i<L;i++){const a=i*2.4,k=i/L;o.position.set(Math.cos(a)*.07,.5,-Math.sin(a)*.07);o.rotation.set(0,a+PI/2,0);o.rotateX(-.95+k*.85);o.scale.setScalar(.8+k*.42);o.updateMatrix();leaf.setMatrixAt(i,o.matrix);leaf.setColorAt(i,c.setHSL(.36+(i%3)*.02,.42,.34+(i%4)*.05))}leaf.castShadow=leaf.receiveShadow=true;plant.add(leaf)}
// Milo, Kevin's cat: one smooth shape melted together from soft blobs, then thin layers of fur on top
const milo=group('milo',0,0),body=new T.Group(),head=new T.Group(),tail=new T.Group(),arm=new T.Group();milo.add(body,arm,tail,head);
const line=(n,f)=>Array.from({length:n},(_,i)=>f(i/(n-1)));
const paw=(x,z,s=1,l=.02,g=0)=>[[x,.1*s,z-.16,.1*s,.095*s,.22,l,1-g],[x,.09*s,z+.02,.115*s,.088*s,.11*s,l,1],...[-1,0,1].map(q=>[x+q*.074*s,.055*s,z+(.115-Math.abs(q)*.025)*s,.043*s,.055*s,.05*s,l*.5,1])];
const CAT={fine:58,layers:26,k:15,grey:'#575e68',body:[[.32,.4,-.1,.62,.4,.48,.12],[.6,.31,.08,.4,.32,.42,.13],[-.28,.3,.0,.42,.33,.42,.1],[-.42,.24,.36,.3,.17,.18,.1,1]],
 arm:[...paw(-.59,.64,1,.028),...paw(-.25,.66,1,.028)],tail:line(12,t=>{const a=-.5+t*1.9;return[.42+Math.cos(a)*.64,.14,.1+Math.sin(a)*.58,.13,.12,.13,.13]}),
 head:{at:[-.42,.57,.34],w:.42,h:.35,d:.35,f:1.22,eye:.17,ex:.23,eo:.08,ey:.25,eh:.27,es:1.05,fur:.06,up:.14,tilt:[.12,.05,.06]}},HD=CAT.head;
// blobs: middle x y z, half sizes, fur length, white 0 to 1
const melt=(to,blobs,k,step,comb)=>{const lo=[9,9,9],hi=[-9,-9,-9];for(const b of blobs)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],b[i]-b[i+3]-.17);hi[i]=Math.max(hi[i],b[i]+b[i+3]+.17)}
 const n=lo.map((l,i)=>Math.ceil((hi[i]-l)/step)+1),[nx,ny,nz]=n,F=new Float32Array(nx*ny*nz);
 const at=(x,y,z)=>{let s=0;for(const b of blobs){const a=(x-b[0])/b[3],c=(y-b[1])/b[4],d=(z-b[2])/b[5],q=Math.sqrt(a*a+c*c+d*d);s+=Math.exp(-k*(q-1)*Math.min(b[3],b[4],b[5]))}return-Math.log(s+1e-9)/k};
 for(let z=0,i=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++,i++)F[i]=at(lo[0]+x*step,lo[1]+y*step,lo[2]+z*step);
 const id=new Int32Array(nx*ny*nz).fill(-1),P=[],N=[],C=[],L=[],I=[],sx=1,sy=nx,sz=nx*ny,g=new T.Color(),G=new T.Color(CAT.grey||'#6b686c'),Wt=new T.Color('#f7f1ea');
 for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){const i=x+y*sy+z*sz;let m=0,c=0,px=0,py=0,pz=0;
  const v=(a,b,d)=>F[i+a*sx+b*sy+d*sz];for(let e=0;e<8;e++)if(v(e&1,e>>1&1,e>>2)<0)m|=1<<e;if(!m||m===255)continue;
  for(let e=0;e<8;e++)for(const [bit,dx,dy,dz] of [[1,1,0,0],[2,0,1,0],[4,0,0,1]]){if(e&bit)continue;const a=v(e&1,e>>1&1,e>>2),f=e|bit,b=v(f&1,f>>1&1,f>>2);if(a<0===b<0)continue;const t=a/(a-b);px+=(e&1)+dx*t;py+=(e>>1&1)+dy*t;pz+=(e>>2)+dz*t;c++}
  px=lo[0]+(x+px/c)*step;py=lo[1]+(y+py/c)*step;pz=lo[2]+(z+pz/c)*step;id[i]=P.length/3;P.push(px,py,pz);
  const h=.012,a=at(px+h,py,pz)-at(px-h,py,pz),b=at(px,py+h,pz)-at(px,py-h,pz),d=at(px,py,pz+h)-at(px,py,pz-h),l=Math.hypot(a,b,d)||1;N.push(a/l,b/l,d/l);
  let w=0,len=0,sum=0;for(const q of blobs){const e=Math.exp(-26*(Math.hypot((px-q[0])/q[3],(py-q[1])/q[4],(pz-q[2])/q[5])-1)*Math.min(q[3],q[4],q[5]));sum+=e;w+=e*(q[7]||0);len+=e*q[6]}
  w=Math.min(1,w/sum*1.35);w=w*w*(3-2*w);g.copy(G).lerp(Wt,w);if(to===head&&CAT.streak!==0){const s=Math.exp(-((px/.022)**2))*Math.max(0,1-Math.abs(py-.06)/.1)*(pz>0?1:0);g.lerp(Wt,s*.6)}let f=len/sum;if(to===head&&pz>0)for(const [ex,ey,er] of [[HD.eye,HD.h*.08,.1],[-HD.eye,HD.h*.08,.1],[0,-HD.h*.2,.1]]){const d=Math.hypot(px-ex,py-ey)/er/HD.f;f*=.12+.88*Math.min(1,d*d*.7)}C.push(g.r,g.g,g.b);L.push(f)}
 for(let z=1;z<nz-1;z++)for(let y=1;y<ny-1;y++)for(let x=1;x<nx-1;x++){const i=x+y*sy+z*sz,a=F[i]<0;for(const [d,u,w] of [[sx,sy,sz],[sy,sz,sx],[sz,sx,sy]]){if(a===F[i+d]<0)continue;const q=[id[i],id[i-u],id[i-u-w],id[i-w]];if(a)I.push(q[0],q[1],q[2],q[0],q[2],q[3]);else I.push(q[0],q[2],q[1],q[0],q[3],q[2])}}
 const geo=new T.BufferGeometry(),A=(n,v,s)=>geo.setAttribute(n,new T.Float32BufferAttribute(v,s));A('position',P,3);A('normal',N,3);A('color',C,3);A('fl',L,1);geo.setIndex(I);
 const skin=new T.Mesh(geo,mat('#9a9a9c',.95,{vertexColors:true,envMapIntensity:1.3}));skin.castShadow=skin.receiveShadow=true;to.add(skin);
 const S2=CAT.layers||22,fg=new T.InstancedBufferGeometry();fg.index=geo.index;for(const k of ['position','normal','color','fl'])fg.setAttribute(k,geo.attributes[k]);fg.setAttribute('sh',new T.InstancedBufferAttribute(new Float32Array(line(S2,t=>t)),1));fg.instanceCount=S2;
 const m=mat('#ffffff',.9,{vertexColors:true,envMapIntensity:1.5});m.onBeforeCompile=s=>{s.uniforms.comb={value:V(...comb)};s.uniforms.fine={value:CAT.fine||62};s.uniforms.low={value:to===head?-9:.012};
  s.vertexShader='attribute float sh;attribute float fl;uniform vec3 comb;uniform float low;varying float vS;varying vec3 vP;\n'+s.vertexShader.replace('#include <begin_vertex>',`vec3 dir=comb-normal*dot(comb,normal);float wv=sin(position.x*17.+position.y*11.)*sin(position.z*15.-position.y*9.);
 vec3 transformed=position+normal*fl*sh*(.62+.12*wv)+(dir*.95+vec3(wv,0.,-wv)*.22)*fl*sh*sh;transformed.y=max(transformed.y,low);vS=sh;vP=position;`);
  s.fragmentShader='uniform float fine;varying float vS;varying vec3 vP;float hs(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 vec3 q=vP*fine,c=floor(q);float r=hs(c),r2=hs(c+7.);vec3 o=vec3(r2,hs(c+3.),hs(c+5.))*.5+.25;float d=length(fract(q)-o);
 if(vS>.02&&(d>.62*(1.-vS*.85)||vS>.35+.65*r))discard;diffuseColor.rgb*=mix(.62,1.3,vS)*(.88+.24*r2);`)};
 const f=new T.Mesh(fg,m);f.raycast=()=>{};f.frustumCulled=false;f.receiveShadow=true;to.add(f)};
melt(body,CAT.body,CAT.k||16,.045,[.7,-.5,.1]);if(CAT.arm)melt(arm,CAT.arm,34,.025,[-.6,-.2,.1]);if(CAT.tail)melt(tail,CAT.tail,16,.036,CAT.sweep||[-.8,-.1,.2]);
const ear=(q)=>line(6,t=>[q*(HD.ex+t*HD.eo),HD.ey+t*HD.eh,-.02-t*.02,.12*(1-t*.86)*HD.es,.07*(1-t*.55)*HD.es,.045*(1-t*.5),.012+(HD.fur*.25),0]);
melt(head,[[0,0,0,HD.w,HD.h,HD.d,HD.fur,0],[-HD.w*.5,-HD.h*.34,HD.d*.2,HD.w*.58,HD.h*.56,HD.d*.66,HD.fur*1.15,HD.cheek||0],[HD.w*.5,-HD.h*.34,HD.d*.2,HD.w*.58,HD.h*.56,HD.d*.66,HD.fur*1.15,HD.cheek||0],[0,-HD.h*.3,HD.d*.72,HD.w*.36,HD.h*.3,HD.d*.34,HD.fur*.35,HD.muzzle||0],...ear(-1),...ear(1)],30,.028,[0,-.55,-.5]);
const front=(x,y)=>{const a=x/(HD.w*1.02),b=(y)/(HD.h*1.0);return HD.d*Math.sqrt(Math.max(.05,1-a*a-b*b))};
const ears=[-1,1].map(q=>{const n=put(new T.ConeGeometry(.066*HD.es,HD.eh*.82,20),mat('#d79aa2',.95,{emissive:'#d79aa2',emissiveIntensity:.08}),q*(HD.ex+HD.eo*.38),HD.ey+HD.eh*.44,.052,head,false);n.scale.z=.28;n.rotation.z=-q*Math.atan2(HD.eo,HD.eh);return n});
const ink=mat('#1c1519',.7),nz=HD.d*1.07;
const nose=put(new T.SphereGeometry(.036*HD.f,18,12),mat(HD.nose||'#3a2c33',.4),0,-HD.h*.16,nz,head,false);nose.scale.set(1.15,.72,.6);
for(const q of [-1,1]){const l=put(new T.TorusGeometry(.03*HD.f,.0055*HD.f,6,14,PI*.95),ink,q*.029*HD.f,-HD.h*.16-.042*HD.f,nz-.004,head,false);l.rotation.z=PI*1.02}
const lids=[],eyes=[];for(const q of [-1,1]){const x=q*HD.eye,y=HD.h*.08,z=front(x,y)+.012;
 const l=put(new T.TorusGeometry(.066*HD.f,.0105*HD.f,8,22,PI*.86),ink,x,y+.03,z+.012,head,false);l.rotation.set(-.08,q*.4,PI*1.07);lids.push(l);
 const e=new T.Group();e.position.set(x,y,z-.028);e.rotation.set(-.05,q*.2,0);head.add(e);put(new T.SphereGeometry(.082*HD.f,28,20),gloss('#c9d158',{roughness:.08,clearcoat:1,emissive:'#626a1c',emissiveIntensity:.4}),0,0,0,e,false).scale.set(.95,.95,.55);put(new T.SphereGeometry(.061*HD.f,22,16),mat('#0b090c',.08),0,0,.027*HD.f,e,false).scale.set(.92,1.04,.5);put(new T.SphereGeometry(.016*HD.f,10,8),new T.MeshBasicMaterial({color:'#fff'}),.022*HD.f,.03*HD.f,.052*HD.f,e,false);e.visible=false;eyes.push(e)}
{const q=[];for(const k of [-1,1]){for(let i=0;i<4;i++)q.push(k*.09,-HD.h*.24+i*.014,nz-.05,k*(HD.w*1.42-i*.012),-HD.h*.42+i*.066,HD.d*.72);}const w=new T.LineSegments(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(q,3)),new T.LineBasicMaterial({color:'#fbf6ee',transparent:true,opacity:.7}));w.raycast=()=>{};head.add(w)}
let awake=0,wokeAt=0;const at0=HD.at,tilt=HD.tilt||[0,0,0];
const purr=(t,s,ease)=>{const w=t<wokeAt?1:0;awake+=(w-awake)*ease(5);const str=awake*(.5+.5*Math.sin(s*1.4));body.scale.set(1+awake*.02,1+(calm?0:Math.sin(s*1.7)*.016)+awake*.03,1);head.position.set(at0[0],at0[1]+awake*HD.up,at0[2]);head.rotation.set(tilt[0]*(1-awake)-.06*awake,tilt[1]*(1-awake)+awake*(calm?.12:Math.sin(s*1.1)*.25),tilt[2]*(1-awake)+awake*(calm?.06:Math.sin(s*.8)*.09));arm.position.x=-.1*str*awake;tail.rotation.y=calm?0:awake*Math.sin(s*3.2)*.06;
 ears.forEach((e,i)=>{e.rotation.x=!calm&&Math.sin(s*.9+i*2)>.985?.12:0});const open=awake>.45;eyes.forEach(e=>{e.visible=open;e.scale.y=!calm&&Math.sin(s*1.3)>.99?.15:1});lids.forEach(l=>{l.visible=!open})};
// a hello on a sticky note
const note=group('note',0,0);
put(new T.PlaneGeometry(1.02,1.02),new T.MeshStandardMaterial({roughness:.9,map:paper(512,512,(g,w)=>{g.fillStyle='#ffd95e';g.fillRect(0,0,w,w);g.fillStyle='#0000000f';g.fillRect(0,0,w,74);g.fillStyle='#2b2118';g.textAlign='center';g.font='800 74px Archivo,Arial,sans-serif';g.fillText("Hi, I'm Kevin.",w/2,216,470);g.font='600 56px Archivo,Arial,sans-serif';g.fillText('Thanks for',w/2,318);g.fillText('stopping by!',w/2,388)}),emissive:'#ffd95e',emissiveIntensity:.05}),0,0,0,note,false);
const mug=group('mug',1.42,.95,.5),clay=gloss('#efe6d6',{roughness:.3});
put(new T.LatheGeometry([[0,0],[.24,0],[.28,.04],[.3,.56],[.27,.56],[.25,.1],[0,.08]].map(p=>new T.Vector2(...p)),48),clay,0,0,0,mug);put(new T.CircleGeometry(.27,36),mat('#2c1407',.2),0,.48,0,mug,false).rotation.x=-PI/2;put(new T.TorusGeometry(.15,.04,14,30),clay,.36,.3,0,mug);
const glow=paper(128,128,g=>{const r=g.createRadialGradient(64,64,0,64,64,64);r.addColorStop(0,'#ffffff');r.addColorStop(.35,'#ffffff55');r.addColorStop(1,'#ffffff00');g.fillStyle=r;g.fillRect(0,0,128,128)});
const halo=(x,y,z,s,c,o,to=S)=>{const h=new T.Sprite(new T.SpriteMaterial({map:glow,color:c,transparent:true,opacity:o,blending:T.AdditiveBlending,depthWrite:false}));h.position.set(x,y,z);h.scale.set(...[].concat(s,s).slice(0,2));to.add(h);return h};
const drift=snow?new T.Points(dropG,new T.PointsMaterial({map:glow,size:.085,transparent:true,opacity:.85,depthWrite:false})):new T.LineSegments(dropG,new T.LineBasicMaterial({color:'#dbe8ff',transparent:true,opacity:.32}));drift.frustumCulled=false;drift.raycast=()=>{};pane.add(drift);fallen(0);
// car lights on the road outside, and gold dust in the lamp light
const specks=(n,size,o)=>{const g=new T.BufferGeometry(),p=new T.BufferAttribute(new Float32Array(n*3),3),c=new T.BufferAttribute(new Float32Array(n*3),3);g.setAttribute('position',p);g.setAttribute('color',c);const m=new T.Points(g,new T.PointsMaterial({map:glow,size,transparent:true,vertexColors:true,depthWrite:false,blending:T.AdditiveBlending,opacity:o}));m.frustumCulled=false;m.raycast=()=>{};m.userData={p,c,seeds:Array.from({length:n},()=>[rnd(),rnd(),rnd()])};return m};
const cars=specks(34,.13,1),dust=specks(46,.035,.8);pane.add(cars);
const drive=s=>{const {p,c,seeds}=cars.userData,night=hour==='night'||hour==='dusk';seeds.forEach(([a,b,d],i)=>{if(i<18){const east=i%2,x=((a+s*(.03+b*.025))%1)*3.2-1.6;p.setXYZ(i,east?x:-x,-1.49+(east?.035:-.03),.02);if(!night)c.setXYZ(i,0,0,0);else if(east)c.setXYZ(i,1,.9,.6);else c.setXYZ(i,1,.12,.08)}
 else{const on=night&&Math.sin(s*(.12+b*.25)+a*40)>.1?.8:0;p.setXYZ(i,(a-.5)*3,-1.3+b*1.1,.02);c.setXYZ(i,on,on*.75,on*.35)}});p.needsUpdate=c.needsUpdate=true};
const float=s=>{const {p,c,seeds}=dust.userData;seeds.forEach(([a,b,d],i)=>{const h=(a+s*(.012+b*.012))%1,w=.35+(1-h)*.75;p.setXYZ(i,.95+Math.sin(d*40+s*.13)*w,.2+h*2,.15+Math.cos(b*40+s*.1)*w);const f=Math.sin(h*PI)*(.55+.45*Math.sin(s*1.3+d*30));c.setXYZ(i,f,f*.72,f*.3)});p.needsUpdate=c.needsUpdate=true};
lamp.add(dust);
const steam=[0,1,2,3].map(()=>halo(0,.6,0,.3,'#ffe9cf',0,mug));
const shine=halo(0,-.12,0,1.9,'#ffb35c',.5,hood);
const neon=paper(1536,480,()=>{}),tubes=(one,two)=>{const g=neon.image.getContext('2d');g.clearRect(0,0,1536,480);g.textAlign='center';g.lineJoin='round';
 for(const [t,y,f,c,w] of [['KEVIN TRAN',240,'600 206px',one,11],['QA ANALYST',405,'600 104px',two,7]]){g.font=f+' Archivo,Arial,sans-serif';g.shadowColor=g.strokeStyle=g.fillStyle=c;g.lineWidth=w;for(const b of [70,34,14]){g.shadowBlur=b;g.strokeText(t,768,y,1440)}g.shadowBlur=0;g.fillStyle=c==='#ff2f92'?'#ffc4e0':'#fff1dc';g.fillText(t,768,y,1440)}neon.needsUpdate=true};
const sign=new T.Group();sign.position.set(-1.35,4.12,-2.16);S.add(sign);for(const x of [-1.4,1.4])put(new T.CylinderGeometry(.015,.015,.5,8),coal,x,.62,0,sign,false);
const glowing=new T.MeshBasicMaterial({map:neon,transparent:true,toneMapped:false,depthWrite:false});put(new T.PlaneGeometry(3.95,1.234),glowing,0,0,.02,sign,false);const aura=halo(0,0,-.06,[6.4,3],'#ff5f8f',.3,sign);

// light
const hemi=new T.HemisphereLight('#7f86c8','#2a1510',.55);S.add(hemi);
const spot=new T.SpotLight('#ffb870',95,16,1.12,.85,1.7);spot.position.set(-1.9,3.1,.1);spot.target.position.set(.2,0,.9);spot.castShadow=true;spot.shadow.mapSize.set(2048,2048);spot.shadow.radius=6;spot.shadow.bias=-.0004;spot.shadow.normalBias=.025;spot.shadow.camera.near=.4;S.add(spot,spot.target);
const pool=new T.PointLight('#ffa957',7,7,1.8);pool.position.set(-2.1,2.3,1.7);S.add(pool);
const moon=new T.DirectionalLight('#7c98ff',.9);moon.position.set(5,6,-1);S.add(moon);
const fill=new T.PointLight('#ffc48a',16,14,1.6);fill.position.set(1.2,3.4,5.4);S.add(fill);
const beam=new T.PointLight('#ffa336',2.6,3.6,1.7);beam.position.set(-.4,1.7,1.35);S.add(beam);
const gem=new T.PointLight('#ffe2bd',3.2,2.6,1.6);gem.position.set(-.5,1.7,1.1);jar.add(gem);
const tint=new T.PointLight('#ff5f9a',9,9,1.6);S.add(tint);
let mood=null,strong=1;
const LOOK={night:['#7f86c8',.55,'#7c98ff',.9,'#ffc48a',16],dusk:['#b79ac0',.8,'#ff9d7a',1.3,'#ffc48a',16],day:['#dfe8ff',1.7,'#fff1d6',2,'#ffc48a',16],cozy:['#8a7fb0',.45,'#7c98ff',.6,'#ffb066',20],sunrise:['#ffd0c0',1.5,'#ffb27a',3,'#ffd0a0',18],neon:['#7a3fd0',.75,'#36d6ff',1.8,'#d04cff',13]};
const daylight=()=>{hour=mood?{cozy:'night',sunrise:'dawn',neon:'night'}[mood]:now();drawSky();const [a,b,c,d,e,f]=LOOK[mood||hour];hemi.color.set(a);hemi.intensity=b;moon.color.set(c);moon.intensity=d;fill.color.set(e);fill.intensity=f;
 const hot=mood==='neon';tubes(hot?'#ff2f92':'#ff8a3c',hot?'#22e0ff':'#ffc04d');tint.color.set(hot?'#ff2f92':'#ff7a3c');aura.material.color.set(hot?'#ff2f92':'#ff7a3c');strong=hot?3.2:1};daylight();
let lit=true,ready=false;
const lamplight=()=>{const on=lit&&ready;spot.intensity=on?95:0;pool.intensity=on?11:0;shine.material.opacity=on?.5:0;bulb.material.color.set(on?'#ffe6b8':'#6b6257');R.shadowMap.needsUpdate=true};

// ---------- looking around ----------
const V=(...a)=>new T.Vector3(...a);
let W=1,H=1,tall=false,home,stops={},yaw=0,pitch=0,wy=0,wp=0,mx=0,my=0,slide=0,lift=0,until=0,raf=0,then=0,born=performance.now(),drag=null,hot=null,asleep=false,eased=false;
const at=V(),eye=V(),wantAt=V(),wantEye=V();
const spots={projects:V(0,.36,1.3),bugs:V(0,2.5,0),work:V(0,.1,1.15),contact:V(0,.02,1.0)};
const lay=()=>{
 W=room.clientWidth;H=room.clientHeight;if(!W||!H)return;tall=H>W&&W<=900;
 const p=(o,x,z,r)=>{o.position.x=x;o.position.z=z;o.rotation.y=r};
 if(tall){p(pc,-.55,-.55,.08);p(jar,1.95,-.5,0);p(clip,-1.72,2.4,.16);p(tel,1.6,2.3,-.25);p(mug,-.03,2.5,.5);p(lamp,-2.75,-1.0,-1.15);p(books,-2.8,-1.0,.05);p(plant,.3,-.75,0);plant.position.y=2.92;plant.scale.setScalar(.45);p(milo,-.95,-.35,.05);milo.position.y=2.97;milo.scale.setScalar(.95);note.position.set(W>600?-2.28:-.82,-.93,3.36);note.scale.setScalar(W>600?.8:1);note.rotation.set(0,0,-.05);sign.position.x=-.95;sign.position.y=4.65;sign.scale.setScalar(.8)}
 else{p(pc,-.5,-.55,.1);p(jar,2.05,-.6,0);p(clip,-2.75,1.35,.28);p(tel,3.15,1.15,-.38);p(mug,1.35,1.25,.5);p(lamp,-3.85,-.8,.12);p(books,-3.85,-.8,.08);p(plant,4.55,-1.15,0);p(milo,-4.62,.62,.3);milo.position.y=0;milo.scale.setScalar(.92);plant.position.y=0;plant.scale.setScalar(1.15);note.position.set(-4.6,4.1,-2.27);note.scale.setScalar(1.15);note.rotation.set(0,0,.06);sign.position.x=-1.35;sign.position.y=4.12;sign.scale.setScalar(.92)}
 lamp.position.y=.4;tint.position.set(sign.position.x,sign.position.y-.5,-.9);spot.position.y=3.5;spot.position.x=tall?-2.3:-2.7;pool.position.x=tall?-1.6:-4.1;
 R.setSize(W,H,false);cam.aspect=W/H;cam.updateProjectionMatrix();
 const t=Math.tan(cam.fov*PI/360),d=tall?Math.max(6/(2*t*cam.aspect),9/(2*t)):Math.max(6.9/(2*t),10/(2*t*cam.aspect));
 home={at:tall?V(-.15,1.35,.4):V(-.1,1.62,0),dir:tall?V(0,.36,1):V(0,.2,1),d};
 const near=(o,y,dir,size)=>{const q=o.position.clone();q.y=y;return{at:q,dir,d:size/(2*t*Math.min(1,cam.aspect*(tall?1:.62)))}};
 stops={projects:near(pc,1.97,V(.1,0,1),tall?1.6:1.25),bugs:near(jar,1.15,V(-.1,tall?.62:.12,1),tall?2.2:2.7),work:near(clip,.1,V(.05,1.5,1),tall?2.2:2.5),contact:near(tel,.6,V(-.1,.5,1),tall?2.1:2.5)};
 R.shadowMap.needsUpdate=true;aim();at.copy(wantAt);eye.copy(wantEye);if(calm||asleep===false&&!raf)frame(performance.now())};
const aim=()=>{const s=open?stops[open]:home,k=open?.35:1,q=s.dir.clone().normalize(),a=Math.atan2(q.x,q.z)+(yaw+mx*.14)*k,e=Math.max(.03,Math.asin(q.y)+(pitch+my*.08)*k);wantAt.copy(s.at);wantEye.set(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e)).multiplyScalar(s.d).add(s.at)};
// the beetle gets loose now and then; catch it to read a bug
let opening=!calm,touched=performance.now(),loose=0,nextOut=performance.now()+16000,route=null;
const PIN=new T.Quaternion().setFromEuler(new T.Euler(1.12,0,0)),aimQ=new T.Quaternion(),turn=new T.Matrix4(),UP=V(0,1,0);
const home0=()=>{loose=0;beetle.userData.k=null;net.scale.setScalar(.01);beetle.position.set(0,1.12,0);beetle.quaternion.copy(PIN);beetle.scale.setScalar(.235);glass.position.y=0;knob.position.y=2.22;glass.rotation.z=0};
const roam=(t,s,dt)=>{if(calm)return;
 if(!loose){if(t>nextOut&&!open&&!opening&&!eased){const o=jar.position,q=(x,y,z)=>V(x-o.x,y,z-o.z),g=.07;route=new T.CatmullRomCurve3(tall?[V(0,1.12,0),V(0,.34,.62),q(1.5,g,.95),q(.85,g,1.75),q(.75,g,2.9),q(-.3,g,3.2),q(-.75,g,2.95),q(-.55,g,2.2),q(.35,g,1.95),q(1.2,g,1.15),V(0,.34,.62),V(0,1.12,0)]:[V(0,1.12,0),V(0,.34,.66),q(2.05,g,1.05),q(1.95,g,2.1),q(.9,g,2.75),q(-.6,g,2.8),q(-1.6,g,2.45),q(-1.2,g,2.15),q(.2,g,2.25),q(1.75,g,1.95),q(2.05,g,1),V(0,.34,.66),V(0,1.12,0)]);loose=.0001;beetle.userData.k='loose';net.scale.setScalar(1)}return}
 if(open&&open!=='bugs'){home0();nextOut=t+25000;return}
 loose+=dt/24;if(loose>=1){home0();nextOut=t+30000;return}
 const u=loose,e=Math.min(1,u/.07,(1-u)/.07),up=Math.min(1,u/.05,Math.abs(u-.16)<.0?1:1);route.getPointAt(u,beetle.position);const d=route.getTangentAt(u);turn.lookAt(V(),d,UP);aimQ.setFromRotationMatrix(turn);beetle.quaternion.slerpQuaternions(PIN,aimQ,e*e*(3-2*e));beetle.rotateY(Math.sin(s*9)*.07*e);beetle.position.y+=Math.abs(Math.sin(s*14))*.012*e;beetle.scale.setScalar(.235-.085*e);
 const lid=Math.min(1,u/.04,(1-u)/.04)*(u<.14||u>.86?1:Math.max(0,1-Math.min(u-.14,.86-u)/.03));glass.position.y=lid*1.15;knob.position.y=2.22+lid*1.15};
const buttons=[...tags.children],v=V();
const frame=t=>{
 const dt=Math.min(.1,Math.max(.001,(t-then)/1000)),s=t/1000,ease=k=>calm?1:1-Math.exp(-dt*k);then=t;
 yaw+=(wy-yaw)*ease(9);pitch+=(wp-pitch)*ease(9);aim();
 const age=t-born,q=calm?1:Math.min(1,age/3400);
 if(q<1){const k=(1-q)**3;wantEye.x-=2.6*k;wantEye.y+=1.1*k;wantEye.z+=(tall?5:4)*k;at.copy(wantAt);eye.copy(wantEye)}else{at.lerp(wantAt,ease(4.2));eye.lerp(wantEye,ease(4.2));if(opening){opening=false;room.classList.remove('intro')}}
 if(!ready&&(calm||age>900)){ready=true;lamplight();tick(1800)}
 R.toneMappingExposure=calm?1.1:age<900?.22:Math.min(1.1,.22+(age-900)/600);
 const buzz=calm||age>2300?1:age<1400?.08:Math.sin(age*.045)+Math.sin(age*.021)>.2?1:.15;glowing.opacity=buzz;aura.material.opacity=.3*buzz;tint.intensity=9*strong*buzz;
 purr(t,s,ease);roam(t,s,dt);
 slide+=((open&&open!=='projects'?1:0)-slide)*ease(4.2);cam.position.copy(eye);cam.lookAt(at);
 // leave room for the open window: beside it on a wide screen, above it on a phone
 cam.setViewOffset(W,H,tall?0:slide*W*.2,tall?slide*H*.27:0,W,H);cam.updateMatrixWorld();
 lift+=((t<until&&!calm?1:0)-lift)*ease(8);doors.forEach((o,i)=>{const q=i?-1:1;o.rotation.set(-.35*lift,q*.7*lift,q*.25*lift)});
 if(!loose){if(open==='bugs'&&!calm)beetle.rotation.z=Math.sin(s*1.1)*.12;else beetle.rotation.z*=.95}
 steam.forEach((h,i)=>{const a=calm?.3+i*.15:(s*.16+i/4)%1;h.position.set(Math.sin(a*6+i)*.07,.55+a*1,0);h.scale.setScalar(.22+a*.55);h.material.opacity=eased?0:Math.sin(a*PI)*.2});
 if(!calm&&!open&&!opening&&t-touched>8000&&age>13000)checks(Math.floor((t-touched-8000)/650)+1);else if(!calm&&age<2900)hello(Math.max(0,Math.min(1,(age-300)/800,(2900-age)/300)));else type(calm?ALL:Math.min(ALL,Math.floor((age-2900)/30)),calm||s%1<.55?1:0);
 dust.visible=!eased&&lit&&ready;cars.visible=!eased;if(!calm&&!eased){fallen(s);drive(s);float(s)}
 R.render(S,cam);
 if(!open)buttons.forEach(b=>{const o=thing[b.dataset.k];v.copy(spots[b.dataset.k]);o.localToWorld(v).project(cam);const w=b.offsetWidth,x=Math.min(W-w-8,Math.max(8,(v.x+1)/2*W-w/2)),y=Math.min(H-52,Math.max(64,(1-v.y)/2*H-22));b.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`})};
// Too slow? Draw fewer pixels first, then hand over to the plain page (unless the visitor asked for the desk).
let count=0,since=0;
const loop=t=>{raf=requestAnimationFrame(loop);frame(t);
 if(asked)return;if(++count===4)since=t;
 if(count>4&&(t-since>2500||count===34)){const each=(t-since)/(count-4);
  if(each<70)asked=true;else if(!eased){eased=true;drift.visible=false;count=0;R.setPixelRatio(Math.min(1,devicePixelRatio||1)*.8);R.setSize(W,H,false)}else if(!open)plain(true);else count=0}};
const run=()=>{cancelAnimationFrame(raf);raf=0;if(calm)frame(performance.now());else if(!document.hidden&&!asleep)raf=requestAnimationFrame(loop)};
view={go:k=>{if(!k){wy=wp=0}if(k==='bugs')until=performance.now()+1400;if(calm)frame(performance.now())},wake:()=>{asleep=false;until=performance.now()+1100;run()},lamp:()=>{lit=!lit;tick(lit?1800:900);$('lampkey').textContent=lit?'Turn the lamp off':'Turn the lamp on';lamplight();if(calm)frame(performance.now())},sleep:()=>{asleep=true;cancelAnimationFrame(raf);raf=0}};
setInterval(()=>{const h=now();if(!mood&&h!==hour){daylight();if(calm&&!asleep)frame(performance.now())}},60000);
thing.window=pane;pane.userData.k='window';
// small labels for whatever the visitor points at
const says=k=>({projects:'See my projects',bugs:'See the bugs',work:'See my work',contact:'Get in touch',note:'Get in touch',lamp:lit?'Turn off':'Turn on',milo:awake>.4?'Hi, Milo!':'Milo, my cat',loose:'Catch it!',mug:'Coffee',plant:'Plant',books:'Books',window:snow?'Snow':'Rain'})[k];
const act=k=>{if(k==='lamp')view.lamp();else if(k==='note')show('contact');else if(k==='milo'){wokeAt=performance.now()+5200;tick(700);if(calm){frame(performance.now());setTimeout(()=>{if(!asleep)frame(performance.now())},5300)}}else if(k==='loose'){home0();nextOut=performance.now()+40000;bug=(bug+1)%BUGS.length;show('bugs')}else if(keys.includes(k))show(k)},can=k=>k==='lamp'||k==='milo'||k==='loose'||k==='note'||keys.includes(k);
const tip=$('tip');let tipOff=0;
const label=(k,e)=>{clearTimeout(tipOff);tip.hidden=!k;if(!k)return;tip.textContent=says(k);const w=tip.offsetWidth;tip.style.transform=`translate(${Math.max(8,Math.min(W-w-8,e.clientX+14))}px,${Math.max(8,e.clientY-40)}px)`};
const ray=new T.Raycaster(),pt=new T.Vector2();
const hits=e=>{const r=cv.getBoundingClientRect();pt.set((e.clientX-r.left)/W*2-1,1-(e.clientY-r.top)/H*2);ray.setFromCamera(pt,cam);let o=ray.intersectObjects(Object.values(thing),true)[0]?.object;while(o&&!o.userData.k)o=o.parent;return o?.userData.k};
cv.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,a:wy,b:wp,far:0};cv.setPointerCapture(e.pointerId)});
cv.addEventListener('pointermove',e=>{
 if(drag){const x=e.clientX-drag.x,y=e.clientY-drag.y;drag.far=Math.max(drag.far,Math.hypot(x,y));wy=Math.max(-.5,Math.min(.5,drag.a-x/W*1.3));wp=Math.max(-.12,Math.min(.4,drag.b+y/H*.9));if(calm)frame(performance.now())}
 else if(e.pointerType==='mouse'){mx=e.clientX/W-.5;my=e.clientY/H-.5;const k=open?null:hits(e);label(k,e);if(k!==hot){hot=k;cv.classList.toggle('hit',can(k));buttons.forEach(b=>b.classList.toggle('hot',b.dataset.k===k))}}});
cv.addEventListener('pointerup',e=>{const tap=drag&&drag.far<7;drag=null;if(!tap)return;if(open)return show(null);const k=hits(e);if(k)act(k);if(k&&!open){label(k,e);if(e.pointerType!=='mouse')tipOff=setTimeout(()=>{tip.hidden=true},1600)}});
cv.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')tip.hidden=true});
cv.addEventListener('pointercancel',()=>{drag=null});
document.addEventListener('visibilitychange',run);
const skip=e=>{touched=performance.now();if(!opening)return;born-=3400;if(e.type==='pointerdown')e.stopPropagation()};
room.addEventListener('pointerdown',skip,true);addEventListener('keydown',skip);cv.addEventListener('pointermove',()=>{touched=performance.now()});
const MOODS=['cozy','sunrise','neon'],names={cozy:'Cozy night',sunrise:'Sunrise',neon:'Neon'};let hintOff=0;
$('mood').addEventListener('click',()=>{mood=mood?MOODS[(MOODS.indexOf(mood)+1)%3]:hour==='night'?'sunrise':'cozy';lit=mood!=='neon';$('lampkey').textContent=lit?'Turn the lamp off':'Turn the lamp on';tick(1300);daylight();lamplight();$('mood').title='Change the mood (now: '+names[mood]+')';$('hint').textContent=names[mood];clearTimeout(hintOff);hintOff=setTimeout(()=>{$('hint').textContent='Pick something on the desk'},2200);if(calm)frame(performance.now())});
const ro=new ResizeObserver(lay);ro.observe(room);lay();
tags.hidden=false;cv.addEventListener('webglcontextlost',fail);clearTimeout(window.deskTimer);window.deskReady=true;$('desk').hidden=false;cv.classList.add('on');$('wait').classList.add('off');if(!calm)room.classList.add('intro');born=touched=performance.now();nextOut=born+16000;run()};
const lib=document.createElement('script'),boot=async()=>{try{await Promise.race([Promise.all(['800 80px Archivo','600 54px "IBM Plex Mono"'].map(f=>document.fonts.load(f))),new Promise(r=>setTimeout(r,1500))]);start()}catch(e){console.warn('No 3D here',e);fail()}};
lib.src='three.min.js';lib.onload=boot;lib.onerror=fail;if(!window.noDesk)document.head.append(lib);
}
