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
