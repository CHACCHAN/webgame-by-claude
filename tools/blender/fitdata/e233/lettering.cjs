// Measure the visible extent on the actual WebP delivered in each E233.
// From frontend, run node ../tools/blender/fitdata/e233/lettering.cjs models-directory.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const lib = require('node:module').createRequire(path.resolve(__dirname, '../../../../frontend/package.json'));
const sharp = lib('sharp');
sharp.concurrency(1);

async function check(folder) {
  for (const suffix of ['', '-keihin', '-keiyo', '-saikyo']) {
    const name = 'e233'+suffix+'.glb';
    const file = fs.readFileSync(path.join(folder, name));
    const jsonEnd = file.readUInt32LE(12)+20;
    const gltf = JSON.parse(file.subarray(20, jsonEnd).toString());
    const face = gltf.materials.find(m => m.name === 'e3_face');
    const tex = gltf.textures[face.pbrMetallicRoughness.baseColorTexture.index];
    const img = gltf.images[tex.extensions.EXT_texture_webp.source];
    const b = gltf.bufferViews[img.bufferView], pos = jsonEnd+8+(b.byteOffset || 0);
    const {data,info:{width,height}} = await sharp(file.subarray(pos,pos+b.byteLength))
      .greyscale().raw().toBuffer({resolveWithObject:true});
    // The bounds are well inside the black band. Separate the wordmark
    // from the two-letter mark to its right. Coordinates are in metres.
    const rect = (left,right) => {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let i=0; i<height; i++) {
        const y = 3.70-2.81*(i+.5)/height;
        if (y<1.813 || y>1.966) continue;
        for (let j=0; j<width; j++) {
          const x = 3.5*(j+.5)/width-1.75;
          if (x<left || x>right || data[i*width+j]<158) continue;
          x0=Math.min(x0,x);
          x1=Math.max(x1,x);
          y0=Math.min(y0,y);
          y1=Math.max(y1,y);
        }
      }
      assert(x1>x0 && y1>y0);
      return [x0,x1,y0,y1,x1-x0,y1-y0].map(v => Math.round(v*1000));
    };
    const company = rect(.087,.927), emblem = rect(.928,1.15);
    console.log(name, width, height, 'mm', company, emblem);
    assert(Math.abs(company[0]-146)<7 && Math.abs(company[1]-908)<7);
    assert(Math.abs(company[2]-1833)<7 && Math.abs(company[3]-1871)<7);
    assert(Math.abs(emblem[0]-956)<7 && Math.abs(emblem[5]-111)<7);
  }
}

check(process.argv[2]).catch(e => { console.error(e); process.exitCode=1; });
