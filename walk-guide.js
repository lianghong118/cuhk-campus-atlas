'use strict';
// Original campus guide. Screen-space scale keeps the bear readable at
// every lens setting. The compass at its feet marks the actual position.
function drawWalkGuide(ctx,x,y,direction,stride,scale){
  const ink='#573327',fur='#b56a3c',gold='#ffcf55',purple='#5b398e',rim='#fff9e9';
  const oval=(u,v,a,b,fill,stroke=ink,width=1.45,angle=0)=>{
    ctx.beginPath();ctx.ellipse(u,v,a,b,angle,0,2*Math.PI);
    ctx.fillStyle=fill;ctx.fill();
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}
  };
  const path=(d,color,width)=>{
    ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke(new Path2D(d));
  };
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.lineCap='round';ctx.lineJoin='round';
  oval(0,0,16,5,'#15201859',null);
  ctx.save();ctx.rotate(direction);
  const arrow=new Path2D('M 26 0 L 14 -7 Q 18 0 14 7 Z');
  ctx.strokeStyle=rim;ctx.lineWidth=4;ctx.stroke(arrow);ctx.fillStyle='#c14d17';ctx.fill(arrow);
  ctx.restore();
  oval(0,0,6,3,'#d85a19',rim,1.7);
  ctx.translate(0,-3-Math.abs(stride)*1.5);
  ctx.rotate(stride*.037);
  const cloth=ctx.createLinearGradient(-9,-28,9,0);
  cloth.addColorStop(0,'#9872d2');cloth.addColorStop(.68,purple);cloth.addColorStop(1,'#362159');
  const head=ctx.createRadialGradient(-7,-44,1,0,-39,21);
  head.addColorStop(0,'#f2bc75');head.addColorStop(.72,'#d69352');head.addColorStop(1,fur);
  // Cream keyline separates the silhouette from grass and dark roofs.
  for(const edge of [true,false]){
    const line=edge?rim:ink,weight=edge?5.5:1.55;
    oval(0,-18,16,11,'#9d4b28',line,weight);
    for(const i of [-1,1]){
      const lift=Math.max(0,stride*i);
      oval(6.8*i,-3-lift*4,6,5.5,fur,line,weight,-i*lift*.5);
      if(!edge&&lift>.1)oval(7*i,-2.5-lift*4,3.7,2.9,'#f9c683',null);
      oval(14*i,-13+stride*3*i,5.3,5,fur,line,weight);
      oval(12*i,-18+stride*2*i,5.6,7.1,cloth,line,weight,-i*.47);
    }
    oval(0,-16,12.8,10.5,cloth,line,weight);
    oval(0,-25,16,6.9,purple,line,weight);
    for(const i of [-1,1])oval(i*14.8,-50,7.2,7.4,fur,line,weight);
    if(!edge){
      for(const i of [-1,1]){
        oval(i*14.8,-50,4.2,4.3,'#ffbf88',ink,.9);
        path('M '+(i*10)+' -22 l '+(i*1.6)+' 8',gold,2.6);
      }
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=gold;ctx.font='900 11px Georgia,serif';
      ctx.fillText('CU',0,-14);
    }
    oval(0,-37.5,19.7,16.7,head,line,weight);
  }
  for(const i of [-1,1]){
    oval(i*8,-38.5,2.5,3.1,'#301d1a',null);
    oval(i*8-.65,-39.7,.86,.89,'#fff',null);
    oval(i*12,-33,3.2,1.85,'#ed9167',null);
  }
  oval(0,-31.8,8.2,6.1,'#ffe4b3',null);
  oval(0,-34,3.15,2.1,'#49261d',null);
  path('M0 -33 V-31 Q-2 -28 -4 -31 M0 -31 Q2 -28 4 -31',ink,1.35);
  ctx.restore();
}
