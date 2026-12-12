// Bake the mip levels already selected by the WebGL viewer. Uses its exact
// createImageBitmap + RGBA8 + generateMipmap path. No image recompression,
// UV or geometry changes. Run with playwright-core, Chrome, and a local server:
// node tools/build-mips.cjs http://127.0.0.1:8080/ /path/to/chrome [--check]
'use strict';
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib');
const assert=require('node:assert/strict'),hash=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const {chromium}=require('playwright-core'),root=path.resolve(__dirname,'..'),scene=require('../stream/film.json');
const out=path.join(root,'stream/mips'),check=process.argv.includes('--check');
function emit(name,data){
  if(check)assert.equal(hash(fs.readFileSync(path.join(out,name))),hash(data),name);
  else fs.writeFileSync(path.join(out,name),data);
}
async function main(){
  const origin=new URL(process.argv[2]);assert(['localhost','127.0.0.1'].includes(origin.hostname));
  const browser=await chromium.launch({executablePath:process.argv[3],args:['--enable-unsafe-swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
  try{
    const page=await browser.newPage();
    await page.route('**/__bake',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
    await page.goto(new URL('__bake',origin).href);
    await page.evaluate(()=>{
      const gl=document.createElement('canvas').getContext('webgl2',{antialias:false});
      if(!gl)throw Error('WebGL 2 unavailable');
      const fb=gl.createFramebuffer(),T=gl.TEXTURE_2D;
      window.extract=async({file,levels,sha256})=>{
        const data=await (await fetch(file)).arrayBuffer();
        const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('');
        if(sha!==sha256)throw Error('Source changed: '+file);
        const image=await createImageBitmap(new Blob([data]),{premultiplyAlpha:'none',colorSpaceConversion:'none'});
        const texture=gl.createTexture();gl.bindTexture(T,texture);
        gl.texImage2D(T,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,image);gl.generateMipmap(T);
        const values=[];
        for(const level of levels){
          const w=Math.max(1,image.width>>level),h=Math.max(1,image.height>>level),pixels=new Uint8Array(w*h*4);
          gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,T,texture,level);
          if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete mip '+file);
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
          if(gl.getError()||gl.isContextLost())throw Error('Readback '+file);
          let raw='';for(let i=0;i<pixels.length;i+=16384)raw+=String.fromCharCode(...pixels.subarray(i,i+16384));
          values.push(btoa(raw));
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteTexture(texture);image.close();return values;
      };
    });
    if(!check)fs.mkdirSync(out,{recursive:true});
    const files=new Map(),first=[],groups=new Map();
    for(const [id,b] of scene.batches.entries())if(b.file&&b.building){
      const [lo,hi]=b.bounds,span=Math.max(...lo.map((x,i)=>hi[i]-x));
      const old=files.get(b.file);
      if(!old||old.span<span)files.set(b.file,{...b,id,span});
    }
    for(const b of files.values()){
      const size=Math.max(...b.size),start=Math.max(0,Math.ceil(Math.log2(size/32)));
      const target=Math.max(0,Math.floor(Math.log2(size/Math.max(128,b.span*.48*4))));
      const levels=[start];
      if(target>0&&target<start&&size>>target<=256)levels.push(target);
      const data=await page.evaluate(b=>window.extract(b),{file:b.file,sha256:b.sha256,levels});
      const items=levels.map((l,j)=>({id:b.id,l,pixels:Buffer.from(data[j],'base64')}));
      first.push(items[0]);
      if(items[1]&&z.gzipSync(items[1].pixels).length<b.bytes*.84){
        const [x,y]=b.bounds[0],key=Math.floor(x/470)+Math.floor(y/510)*10;
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(items[1]);
      }
      if(first.length%80===0)console.log(first.length,'materials');
    }
    function pack(items,label){
      const raw=Buffer.concat(items.map(i=>i.pixels)),bytes=z.gzipSync(raw,{level:9});
      const file=label+'-'+hash(bytes).slice(0,12)+'.bin.gz';
      emit(file,bytes);
      return {file,size:bytes.length,bytes:raw.length,sha256:hash(raw),items:items.map(i=>[i.id,i.l])};
    }
    const catalog={source:scene.sourceSHA256,images:hash([...files.values()].map(b=>b.sha256).join('')),
      first:pack(first,'first'),packs:[...groups.values()].map(items=>pack(items,'area'))};
    // Whole small originals in local groups. Avoid re-downloading large
    // neighbours in the old image packs when a native mip already suffices.
    const reduced=new Set(catalog.packs.flatMap(p=>p.items.map(([id])=>id)));
    const local=new Map();
    for(const b of files.values())if(!reduced.has(b.id)&&b.bytes<200000){
      const [x,y]=b.bounds[0],key=Math.floor(x/650)+10*Math.floor(y/690);
      if(!local.has(key))local.set(key,[]);
      local.get(key).push(b);
    }
    catalog.sets=[...local.values()].filter(g=>g.length>1).map(g=>{
      const bytes=Buffer.concat(g.map(b=>fs.readFileSync(path.join(root,b.file))));
      const file='small-'+hash(bytes).slice(0,12)+'.bin';emit(file,bytes);
      return {file:'stream/mips/'+file,size:bytes.length,ids:g.map(b=>b.id)};
    });
    emit('index.json',JSON.stringify(catalog)+'\n');
    console.log('First paint',first.length,catalog.first.file,catalog.first.size,'overview',catalog.packs.reduce((s,p)=>s+p.size,0));
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
