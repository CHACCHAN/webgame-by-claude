// Compare two --stills folders before showing their images as an overlay.
// node check-stills.cjs game-base game-final [--quality] tobu30000 ...
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const lib = require('node:module').createRequire(path.resolve(__dirname, '../../../../frontend/package.json'));
const three = import(path.join(path.dirname(lib.resolve('three')), 'three.module.js'));
const sharp = lib('sharp');
const views = require('./views.json');

async function read(dir, id, ultra) {
  const root = path.join(dir, id.replace(/^tobu/, ''), 'edwards-dawn');
  const record = JSON.parse(fs.readFileSync(root + '.json', 'utf8'));
  assert.equal(record.id, id, root);
  assert.deepEqual(record.settings, {
    quality: ultra ? 'ultra' : 'medium', surfaceDetail: ultra ? 3 : 1,
    shadowMapSize: ultra ? 4096 : 1024, pixelRatio: 1, course: 'edwards', timeOfDay: 'dawn',
  }, root + ' settings');
  const { PerspectiveCamera } = await three;
  const images = new Set();
  for (const [view, from, at] of views) {
    const file = root + '-' + view + '.jpg';
    const { fov, matrix, backend } = record.cameras[view];
    assert.equal(fov, 66, file);
    assert(['WebGLBackend', 'WebGPUBackend'].includes(backend), file + ' backend');
    assert(matrix.length === 16 && matrix.every(Number.isFinite), file + ' matrix');
    // Independent nominal camera in the leading car frame. Only the depth
    // row depends on the renderer and clipping planes. Compare it below too.
    const camera = new PerspectiveCamera(fov, 16/9);
    camera.position.fromArray(from, 2);
    camera.lookAt(...at.slice(2));
    camera.updateMatrixWorld();
    const expected = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements;
    assert(matrix.every((v, i) => i%4 === 2 || Math.abs(v - expected[i]) < 1e-6), file + ' pose');
    const image = sharp(file);
    const { width, height } = await image.metadata();
    assert.deepEqual([width, height], [1920, 1080], file);
    const pixels = await image.resize(192, 108).greyscale().raw().toBuffer();
    assert(Math.max(...pixels) - Math.min(...pixels) > 40, file + ' low contrast');
    images.add(pixels.toString('base64'));
  }
  assert.equal(images.size, views.length, root + ' duplicated view');
  return record.cameras;
}

async function main(left, right, ...ids) {
  const quality = ids[0] === '--quality';
  if (quality) ids.shift();
  assert(ids.length && ids.every(id => /^[a-z][a-z0-9]+(-[a-z0-9]+)?$/.test(id)),
    'Usage: node check-stills.cjs <left> <right> [--quality] <train id> ...');
  sharp.concurrency(1);
  for (const id of ids) {
    const a = await read(left, id, false), b = await read(right, id, quality);
    let worst = 0;
    for (const [name] of views) {
      assert.equal(a[name].backend, b[name].backend, id + ' ' + name + ' backend');
      const delta = a[name].matrix.map((v, i) => Math.abs(v - b[name].matrix[i]));
      assert(Math.max(...delta) < 1e-6, id + ' ' + name + ' projection changed');
      worst = Math.max(worst, ...delta);
    }
    console.log(id, views.length, 'pairs, max matrix difference', worst);
  }
}

main(...process.argv.slice(2)).catch(e => { console.error(e); process.exitCode = 1; });
