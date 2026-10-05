/* eslint-disable @typescript-eslint/no-require-imports -- Compile the route for Node's test runner. */
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const Module = require('node:module');
const route = new Module('building-streetview-route');
route._compile(ts.transpileModule(fs.readFileSync('app/api/building-streetview/route.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, 'building-streetview-route.cjs');
const { GET } = route.exports;
const nativeFetch = global.fetch;
const original = { maps: process.env.GOOGLE_MAPS_API_KEY, street: process.env.GOOGLE_STREET_VIEW_API_KEY };
after(() => {
  global.fetch = nativeFetch;
  for (const [key, value] of [['GOOGLE_MAPS_API_KEY', original.maps], ['GOOGLE_STREET_VIEW_API_KEY', original.street]]) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});
const request = (address = '350 5th Avenue, New York, NY 10118') => new Request(`http://localhost/api/building-streetview?${new URLSearchParams({ address })}`);

test('validates addresses and missing configuration without provider calls', async () => {
  global.fetch = () => { throw new Error('Unexpected provider call'); };
  delete process.env.GOOGLE_MAPS_API_KEY;
  delete process.env.GOOGLE_STREET_VIEW_API_KEY;
  for (const address of ['', 'x'.repeat(251), 'invalid\naddress']) assert.equal((await GET(request(address))).status, 400);
  assert.equal((await GET(request())).status, 503);
});

test('proxies imagery privately and requests errors instead of gray placeholders', async () => {
  process.env.GOOGLE_MAPS_API_KEY = 'maps-secret';
  global.fetch = async (url) => {
    assert.equal(url.origin, 'https://maps.googleapis.com');
    assert.equal(url.searchParams.get('key'), 'maps-secret');
    assert.equal(url.searchParams.get('return_error_code'), 'true');
    assert.equal(url.searchParams.get('location'), '350 5th Avenue, New York, NY 10118');
    return new Response(new Uint8Array([255, 216, 255]), { headers: { 'Content-Type': 'image/jpeg' } });
  };
  const response = await GET(request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/jpeg');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await response.arrayBuffer()).byteLength, 3);
});

test('coverage gaps, denied access, invalid images and outages permit map fallback without leaking errors', async () => {
  for (const status of [404, 403, 500, 200]) {
    global.fetch = async () => new Response('secret provider detail', { status });
    const response = await GET(request());
    assert.equal(response.status, 502);
    assert.equal(await response.text(), '');
  }
  global.fetch = async () => { throw new Error('secret URL'); };
  assert.equal((await GET(request())).status, 502);
});
