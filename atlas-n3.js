// N3 before the 1993–94 extension. Original lower wall triangle ranges.
// The flat roof is an interpretation along the existing wall joint, not a surveyed roof.
// https://www.lib.cuhk.edu.hk/en/libraries/nal/nal50/gallery-1990s/
// https://alumni.com.cuhk.edu.hk/e-news/wu/
const atlasN3Early={ranges:{"304":[[1074,1081],[1098,1147],[1217,1223]],"305":[],"306":[[4,6]]},cap:[955.385986328125,774.6480712890625,150.33700561523438,986.963623046875,774.7133178710938,150.33700561523438,986.9063110351562,805.8558959960938,150.33700561523438,955.385986328125,774.6480712890625,150.33700561523438,986.9063110351562,805.8558959960938,150.33700561523438,955.2664184570312,805.5816040039062,150.33700561523438]};

// Apply solely to snapshots preceding the 1993–94 addition. For modern
// visits the original VAOs are drawn without a second pass or any edits.
function earlyLibraryRoof(gl){
  const vao=gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(atlasN3Early.cap),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0,3,gl.FLOAT,false,12,0);
  return vao;
}

// H3 and the north wing are one original textured batch. The 2012 opening
// is documented at https://www.lib.cuhk.edu.hk/en/libraries/ul/ul50/gallery-2010-2022/.
// The two cuts follow present roof and wall joints. They are estimates, not
// a survey of the old facade. Only the new section receives a plain finish.
const libraryJoint={west:578.10,north:988.24};
function universityLibraryClip(points){
  function clip(poly,axis,limit){
    const out=[];
    let a=poly.at(-1);
    for(const b of poly){
      if((a[axis]<limit)!==(b[axis]<limit)){
        const t=(limit-a[axis])/(b[axis]-a[axis]);
        const p=a.map((v,i)=>v+t*(b[i]-v)); // interpolate position, UV and normal together
        p[axis]=limit;out.push(p);
      }
      if(b[axis]>=limit)out.push(b);
      a=b;
    }
    return out;
  }
  return clip(clip(points,1,libraryJoint.north),0,libraryJoint.west);
}
function universityLibrarySection(xyz,raw){
  const wall=[],section=[],{west,north}=libraryJoint,floor=97.22;
  const point=i=>Array.from(xyz.subarray(8*i,8*i+8));
  for(let i=0;i<raw.length;i+=3){
    const tri=[point(raw[i]),point(raw[i+1]),point(raw[i+2])];
    const poly=universityLibraryClip(tri);
    for(let j=2;j<poly.length;j++)wall.push(...poly[0],...poly[j-1],...poly[j]);
    // Follow the stepped roof rather than spanning its recess with a box.
    // On this model both new elevations have a single upper contour.
    for(let j=0;j<poly.length;j++){
      const p=poly[j],q=poly[(j+1)%poly.length];
      if(p[2]<118.5||p[2]!==q[2])continue;
      const x=p[0]===west&&q[0]===west;
      if(!x&&!(p[1]===north&&q[1]===north))continue;
      const corner=(v,z)=>[v[0],v[1],z,0,0,x?-1:0,x?0:-1,0];
      const a=corner(p,p[2]),b=corner(q,q[2]),c=corner(p,floor),d=corner(q,floor);
      section.push(...b,...a,...c,...b,...c,...d);
    }
  }
  return {data:new Float32Array(wall.concat(section)),walls:wall.length/8,cap:section.length/8};
}
function drawEarlyUniversityLibrary(gl,b,u){
  if(!b.section){
    const {data,walls,cap}=universityLibrarySection(b.library.xyz,b.library.raw);
    const vao=gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    for(const [loc,n,off] of [[0,3,0],[1,2,12],[2,3,20]]){
      gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,n,gl.FLOAT,false,32,off);
    }
    b.section={vao,walls,cap};
    b.library=null;
  }
  const {vao,walls,cap}=b.section;
  gl.bindVertexArray(vao);
  gl.drawArrays(gl.TRIANGLES,0,walls);
  gl.uniform1i(u.textured,false);
  gl.uniform3fv(u.pigment,[.52,.49,.44]);
  gl.drawArrays(gl.TRIANGLES,walls,cap);
  gl.uniform3fv(u.pigment,b.base);
}
