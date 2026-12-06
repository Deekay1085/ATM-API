// Created by Deekay1085
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app.js';
import { closeDb, initDb } from '../src/db.js';

let server: Server;
let base = '';
let counter = 0;

before(async () => {
  await initDb();
  await new Promise<void>((resolve) => {
    server = createApp().listen(0, resolve);
  });
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.close();
  await closeDb();
});

interface CallOptions {
  body?: unknown;
  raw?: string;
  pin?: string;
}

async function call(method: string, path: string, { body, raw, pin }: CallOptions = {}) {
  const headers: Record<string, string> = {};
  if (body !== undefined || raw !== undefined) headers['Content-Type'] = 'application/json';
  if (pin !== undefined) headers['X-PIN'] = pin;
  const res = await fetch(base + path, {
    method,
    headers,
    body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (await res.json()) as any };
}

// Unique email each run because the database persists between runs.
const register = async () =>
  (
    await call('POST', '/customers', {
      body: { name: 'Ann', email: `ann-${Date.now()}-${counter++}@test.com`, pin: '1234' },
    })
  ).json;

test('health', async () => {
  assert.deepEqual(await call('GET', '/health'), { status: 200, json: { status: 'ok' } });
});

test('register: 201, 10-digit account number, no PIN returned', async () => {
  const r = await call('POST', '/customers', {
    body: { name: 'Ann', email: `reg-${Date.now()}@test.com`, pin: '1234' },
  });
  assert.equal(r.status, 201);
  assert.match(r.json.account_number, /^\d{10}$/);
  assert.equal(r.json.balance, '0.00');
  assert.equal('pin' in r.json, false);
});

test('register: validation errors and duplicate email (ignore case)', async () => {
  const bad = [
    { email: 'a@b.com', pin: '1234' },
    { name: 'A', email: 'nope', pin: '1234' },
    { name: 'A', email: 'a@b.com', pin: 1234 },
    { name: 'A', email: 'a@b.com', pin: '123' },
  ];
  for (const body of bad) assert.equal((await call('POST', '/customers', { body })).status, 400);
  assert.equal((await call('POST', '/customers', { raw: '{oops' })).status, 400);

  const email = `dup-${Date.now()}@test.com`;
  await call('POST', '/customers', { body: { name: 'A', email, pin: '1234' } });
  const dup = await call('POST', '/customers', {
    body: { name: 'B', email: email.toUpperCase(), pin: '1234' },
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.json.error.code, 'DUPLICATE_EMAIL');
});

test('deposit 0.1 then 0.2 gives "0.30"', async () => {
  const { account_number: n } = await register();
  await call('POST', `/accounts/${n}/deposit`, { body: { amount: 0.1 }, pin: '1234' });
  const r = await call('POST', `/accounts/${n}/deposit`, { body: { amount: 0.2 }, pin: '1234' });
  assert.equal(r.json.balance, '0.30');
});

test('amount validation', async () => {
  const { account_number: n } = await register();
  for (const amount of [0, -5, 1.234, '5', null])
    assert.equal(
      (await call('POST', `/accounts/${n}/deposit`, { body: { amount }, pin: '1234' })).status,
      400,
    );
});

test('withdraw rules', async () => {
  const { account_number: n } = await register();
  await call('POST', `/accounts/${n}/deposit`, { body: { amount: 100 }, pin: '1234' });
  assert.equal(
    (await call('POST', `/accounts/${n}/withdraw`, { body: { amount: 15 }, pin: '1234' })).status,
    400,
  );
  const over = await call('POST', `/accounts/${n}/withdraw`, { body: { amount: 200 }, pin: '1234' });
  assert.equal(over.status, 422);
  assert.equal(over.json.error.code, 'INSUFFICIENT_FUNDS');
  const ok = await call('POST', `/accounts/${n}/withdraw`, { body: { amount: 40 }, pin: '1234' });
  assert.equal(ok.json.balance, '60.00');
  assert.equal((await call('GET', `/accounts/${n}/balance`, { pin: '1234' })).json.balance, '60.00');
});

test('unknown account is 404 even without a PIN', async () => {
  const r = await call('GET', '/accounts/0000000000/balance');
  assert.equal(r.status, 404);
  assert.equal(r.json.error.code, 'ACCOUNT_NOT_FOUND');
});

test('3rd wrong PIN locks; correct PIN resets the count', async () => {
  const { account_number: n } = await register();
  const bal = (pin?: string) => call('GET', `/accounts/${n}/balance`, { pin });

  assert.equal((await bal('0000')).status, 401);
  assert.equal((await bal('0000')).status, 401);
  assert.equal((await bal('1234')).status, 200); // resets the count
  assert.equal((await bal('0000')).status, 401);
  assert.equal((await bal()).status, 401);
  const third = await bal('0000');
  assert.equal(third.status, 423);
  assert.equal(third.json.error.code, 'ACCOUNT_LOCKED');
  assert.equal((await bal('1234')).status, 423); // locked even with the right PIN
});

test('failed requests never change the balance', async () => {
  const { account_number: n } = await register();
  await call('POST', `/accounts/${n}/deposit`, { body: { amount: 50 }, pin: '9999' });
  await call('POST', `/accounts/${n}/deposit`, { body: { amount: -1 }, pin: '1234' });
  assert.equal((await call('GET', `/accounts/${n}/balance`, { pin: '1234' })).json.balance, '0.00');
});
