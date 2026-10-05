/* eslint-disable @typescript-eslint/no-require-imports -- This Node test compiles the server route to CommonJS. */
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const Module = require('node:module');

const compiled = ts.transpileModule(fs.readFileSync('app/api/building-photos/route.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const route = new Module('building-photos-route');
route._compile(compiled, 'building-photos-route.cjs');
const { GET } = route.exports;
const clientResponse = new Module('building-photo-response');
clientResponse._compile(ts.transpileModule(fs.readFileSync('lib/building-photo-response.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, 'building-photo-response.cjs');
const { readBuildingPhotos } = clientResponse.exports;
const nativeFetch = global.fetch;
const originalKey = process.env.GOOGLE_MAPS_API_KEY;
after(() => { global.fetch = nativeFetch; if (originalKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY; else process.env.GOOGLE_MAPS_API_KEY = originalKey; });
const request = (query) => new Request(`http://localhost/api/building-photos?${query}`);
const address = '350 5th Avenue, Manhattan, NY 10118';
const component = (type, longText, shortText) => ({ types: [type], longText, shortText });
const place = {
  formattedAddress: address,
  addressComponents: [component('street_number', '350'), component('route', '5th Avenue'), component('administrative_area_level_1', 'New York', 'NY'), component('sublocality', 'Manhattan'), component('postal_code', '10118')],
  photos: [{ name: 'places/example/photos/test-photo', authorAttributions: [{ displayName: 'Photographer', uri: 'https://maps.google.com/example' }] }],
};

test('rejects missing input and missing credentials without upstream calls', async () => {
  global.fetch = () => { throw new Error('Unexpected upstream request'); };
  delete process.env.GOOGLE_MAPS_API_KEY;
  assert.equal((await GET(request('address=test'))).status, 503);
  process.env.GOOGLE_MAPS_API_KEY = 'test-secret';
  assert.equal((await GET(request(''))).status, 400);
});

test('matches address, preserves credits, and proxies signed photo without exposing key', async () => {
  process.env.GOOGLE_MAPS_API_KEY = 'test-secret';
  global.fetch = async () => Response.json({ places: [place] });
  const result = await GET(request(new URLSearchParams({ address })));
  const data = await result.json();
  assert.equal(data.photos.length, 1);
  assert.equal(data.photos[0].authors[0].displayName, 'Photographer');
  assert.ok(!JSON.stringify(data).includes('test-secret'));
  let call = 0;
  global.fetch = async () => ++call === 1 ? Response.json({ photoUri: 'https://lh3.googleusercontent.com/photo' }) : new Response(new Uint8Array([255, 216, 255]), { headers: { 'Content-Type': 'image/jpeg' } });
  const image = await GET(new Request(`http://localhost${data.photos[0].src}`));
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/jpeg');
  assert.equal(image.headers.get('cache-control'), 'no-store');
  assert.equal((await image.arrayBuffer()).byteLength, 3);
  const tampered = new URL(`http://localhost${data.photos[0].src}`);
  tampered.searchParams.set('photo', 'places/other/photos/other');
  assert.equal((await GET(new Request(tampered))).status, 400);
});

test('does not substitute nearby addresses, another borough, or an unmatched ZIP', async () => {
  global.fetch = async () => Response.json({ places: [place] });
  for (const input of ['351 5th Avenue, Manhattan, NY 10118', '350 5th Avenue, Brooklyn, NY', '350 5th Avenue, NY 11201']) {
    assert.deepEqual((await (await GET(request(new URLSearchParams({ address: input })))).json()).photos, []);
  }
});

test('handles empty results and provider denial without leaking provider errors', async () => {
  global.fetch = async () => Response.json({ places: [] });
  assert.deepEqual((await (await GET(request(new URLSearchParams({ address })))).json()).photos, []);
  global.fetch = async () => Response.json({ error: { message: 'secret upstream URL' } }, { status: 403 });
  const denied = await GET(request(new URLSearchParams({ address })));
  assert.equal(denied.status, 503);
  assert.ok(!(await denied.text()).includes('secret upstream URL'));
});

test('rejects invalid photo links before making billable requests', async () => {
  global.fetch = () => { throw new Error('Unexpected upstream request'); };
  assert.equal((await GET(request('photo=places/test/photos/test&expires=1000000000000&signature=bad'))).status, 400);
});

test('HTML error pages produce a readable gallery error, not a JSON parsing exception', async () => {
  for (const status of [404, 500]) {
    await assert.rejects(readBuildingPhotos(new Response('<!DOCTYPE html><html>Not found</html>', {
      status, headers: { 'Content-Type': 'text/html' },
    })), new RegExp(`temporarily unavailable \\(HTTP ${status}\\)`));
  }
});

test('handles malformed JSON and invalid photo payloads', async () => {
  await assert.rejects(readBuildingPhotos(new Response('<html>', { headers: { 'Content-Type': 'application/json' } })), /invalid response/);
  await assert.rejects(readBuildingPhotos(Response.json({ photos: {} })), /invalid response/);
  await assert.rejects(readBuildingPhotos(Response.json({ photos: [null] })), /invalid response/);
  await assert.rejects(readBuildingPhotos(Response.json({ error: 'Photo access denied' }, { status: 503 })), /Photo access denied/);
  assert.deepEqual(await readBuildingPhotos(Response.json({ photos: [] })), []);
});
