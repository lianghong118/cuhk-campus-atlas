'use strict';
let sectionRecord=null;
function showProfile(key,ids){
 sectionRecord=SECTIONS[key]||SECTIONS[ids[0]];document.getElementById('section-chart').hidden=!sectionRecord;
 if(sectionRecord)requestAnimationFrame(drawProfile);
}
function drawProfile(){
 const s=sectionRecord,c=document.getElementById('profile');if(!s||!c.clientWidth)return;
 const w=c.clientWidth,h=201,r=Math.min(devicePixelRatio||1,2);c.width=Math.round(w*r);c.height=h*r;
 const ctx=c.getContext('2d');ctx.setTransform(r,0,0,r,0,0);ctx.clearRect(0,0,w,h);const xx=45,yy=13,ww=w-57,hh=h-40;
 const vals=[...s.upper,...s.lower,...s.support,...s.soil].filter(v=>v!==null),low=Math.floor(Math.min(...vals))-1,high=Math.ceil(Math.max(...vals))+1;
 const Y=v=>yy+hh*(high-v)/(high-low),X=i=>xx+i*ww/(s.soil.length-1);
 ctx.font='12px system-ui';ctx.fillStyle='#546659';ctx.fillText('mPD',2,12);
 for(let i=0;i<4;i++){const v=low+(high-low)*i/3,y=Y(v);ctx.strokeStyle='#d7ded0';ctx.beginPath();ctx.moveTo(xx,y);ctx.lineTo(w-12,y);ctx.stroke();ctx.fillText(v.toFixed(1),3,y+4)}
 ctx.fillText('0 m',xx,h-5);ctx.textAlign='right';ctx.fillText(s.length.toFixed(0)+' m',w-11,h-5);ctx.textAlign='left';
 for(const [key,color,dash] of [['soil','#437448',[]],['upper','#345d84',[]],['support','#81638f',[3,3]],['lower','#b86934',[]]]){
  ctx.strokeStyle=color;ctx.lineWidth=key==='soil'?2.4:1.6;ctx.setLineDash(dash);ctx.beginPath();let mid=false;
  s[key].forEach((v,i)=>{if(v===null){mid=false;return}if(mid)ctx.lineTo(X(i),Y(v));else ctx.moveTo(X(i),Y(v));mid=true});ctx.stroke();
 }
}
new ResizeObserver(()=>requestAnimationFrame(drawProfile)).observe(document.getElementById('profile'));
