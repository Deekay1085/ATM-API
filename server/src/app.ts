// Created by Deekay1085
import { randomInt } from 'node:crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { getPool } from './db.js';
import { ApiError } from './errors.js';
import { formatCents, toCents } from './money.js';
import { hashPin, verifyPin } from './security.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_ATTEMPTS = 3;

interface AccountRow extends RowDataPacket {
  id: number;
  account_number: string;
  pin_hash: string;
  balance_cents: number;
  failed_attempts: number;
  locked: number;
}

const validation = (message: string) => new ApiError(400, 'VALIDATION_ERROR', message);

// Body is read as text so that bad JSON can be reported *after* the
// account / locked / PIN checks, as the brief's error order requires.
function parseBody(req: Request): Record<string, unknown> | null {
  if (typeof req.body !== 'string' || !req.body.trim()) return null;
  try {
    const data: unknown = JSON.parse(req.body);
    return data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function parseAmount(req: Request): number {
  const body = parseBody(req);
  if (!body) throw validation('Body must be valid JSON.');
  const cents = toCents(body.amount);
  if (cents === null) throw validation('amount must be a number above 0 with at most 2 decimals.');
  return cents;
}

/**
 * Runs `work` inside a transaction with the account row locked (SELECT ... FOR UPDATE),
 * so two requests can never change one balance at the same time.
 * Order of checks: account exists -> locked -> PIN -> (work: amount checks).
 *
 * Any ApiError thrown here is COMMITTED, not rolled back: wrong-PIN attempts and the
 * lock must persist, and `work` only throws ApiError before it changes the balance.
 * Any other error is rolled back.
 */
async function withAccount<T>(
  accountNumber: string,
  pin: string | undefined,
  work: (conn: PoolConnection, account: AccountRow) => Promise<T>,
): Promise<T> {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query<AccountRow[]>(
      `SELECT id, account_number, pin_hash, balance_cents, failed_attempts, locked
         FROM customers WHERE account_number = ? FOR UPDATE`,
      [accountNumber],
    );
    const account = rows[0];
    if (!account) throw new ApiError(404, 'ACCOUNT_NOT_FOUND', 'Account not found.');
    if (account.locked) throw new ApiError(423, 'ACCOUNT_LOCKED', 'Account is locked.');

    if (!(await verifyPin(pin, account.pin_hash))) {
      const attempts = account.failed_attempts + 1;
      const lock = attempts >= MAX_ATTEMPTS;
      await conn.query('UPDATE customers SET failed_attempts = ?, locked = ? WHERE id = ?', [
        attempts,
        lock ? 1 : 0,
        account.id,
      ]);
      throw lock
        ? new ApiError(423, 'ACCOUNT_LOCKED', 'Too many wrong PIN attempts. Account is locked.')
        : new ApiError(401, 'INVALID_PIN', 'Wrong or missing PIN.');
    }

    if (account.failed_attempts > 0) {
      await conn.query('UPDATE customers SET failed_attempts = 0 WHERE id = ?', [account.id]);
    }

    const result = await work(conn, account);
    await conn.commit();
    return result;
  } catch (err) {
    if (err instanceof ApiError) await conn.commit();
    else await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// ---------- route handlers ----------
async function createCustomer(req: Request, res: Response): Promise<void> {
  const body = parseBody(req);
  if (!body) throw validation('Body must be valid JSON.');

  const { name, email, pin } = body;
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100)
    throw validation('name is required.');
  if (typeof email !== 'string' || !EMAIL_RE.test(email.trim()) || email.trim().length > 254)
    throw validation('email is not valid.');
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin))
    throw validation('pin must be a string of exactly 4 digits.');

  const cleanName = name.trim();
  const cleanEmail = email.trim();
  const pinHash = await hashPin(pin);

  for (let attempt = 0; attempt < 5; attempt++) {
    const accountNumber = String(randomInt(1_000_000_000, 10_000_000_000));
    try {
      await getPool().query<ResultSetHeader>(
        `INSERT INTO customers (account_number, name, email, email_lower, pin_hash)
         VALUES (?, ?, ?, ?, ?)`,
        [accountNumber, cleanName, cleanEmail, cleanEmail.toLowerCase(), pinHash],
      );
      res.status(201).json({
        account_number: accountNumber,
        name: cleanName,
        email: cleanEmail,
        balance: '0.00',
      });
      return;
    } catch (err) {
      const e = err as { code?: string; sqlMessage?: string };
      if (e.code !== 'ER_DUP_ENTRY') throw err;
      if ((e.sqlMessage ?? '').includes('uq_email_lower'))
        throw new ApiError(409, 'DUPLICATE_EMAIL', 'Email is already registered.');
      // otherwise the random account number collided: try another one
    }
  }
  throw new Error('Could not generate a unique account number.');
}

async function getBalance(req: Request, res: Response): Promise<void> {
  const result = await withAccount(req.params.accountNumber, req.header('x-pin'), async (_c, acc) => ({
    account_number: acc.account_number,
    balance: formatCents(acc.balance_cents),
  }));
  res.json(result);
}

async function deposit(req: Request, res: Response): Promise<void> {
  const result = await withAccount(req.params.accountNumber, req.header('x-pin'), async (conn, acc) => {
    const cents = parseAmount(req);
    const newBalance = acc.balance_cents + cents;
    if (!Number.isSafeInteger(newBalance)) throw validation('amount is too large.');
    await conn.query('UPDATE customers SET balance_cents = ? WHERE id = ?', [newBalance, acc.id]);
    return { account_number: acc.account_number, balance: formatCents(newBalance) };
  });
  res.json(result);
}

async function withdraw(req: Request, res: Response): Promise<void> {
  const result = await withAccount(req.params.accountNumber, req.header('x-pin'), async (conn, acc) => {
    const cents = parseAmount(req);
    if (cents % 1000 !== 0) throw validation('Withdrawals must be multiples of R10.');
    if (cents > acc.balance_cents)
      throw new ApiError(422, 'INSUFFICIENT_FUNDS', 'Insufficient funds.');
    const newBalance = acc.balance_cents - cents;
    await conn.query('UPDATE customers SET balance_cents = ? WHERE id = ?', [newBalance, acc.id]);
    return { account_number: acc.account_number, balance: formatCents(newBalance) };
  });
  res.json(result);
}

// ---------- app ----------
const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res).catch(next);
  };

export function createApp() {
  const app = express();

  // CORS so the React client (another port) can call the API.
  app.use((req, res, next) => {
    res.set({
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, X-PIN',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    });
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });
  app.use(express.text({ type: () => true, limit: '10kb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.post('/customers', wrap(createCustomer));
  app.get('/accounts/:accountNumber/balance', wrap(getBalance));
  app.post('/accounts/:accountNumber/deposit', wrap(deposit));
  app.post('/accounts/:accountNumber/withdraw', wrap(withdraw));

  app.use(() => {
    throw new ApiError(404, 'NOT_FOUND', 'Route not found.');
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ApiError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    if ((err as { type?: string })?.type === 'entity.too.large') {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Body is too large.' } });
      return;
    }
    console.error(err);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } });
  });

  return app;
}
