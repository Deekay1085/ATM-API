// Created by Deekay1085
import mysql from 'mysql2/promise';
import type { Pool } from 'mysql2/promise';

let pool: Pool | undefined;

export function getPool(): Pool {
  if (!pool) throw new Error('Database not initialised. Call initDb() first.');
  return pool;
}

// Creates the database and table if they do not exist yet, then opens the pool.
export async function initDb(): Promise<void> {
  const database = process.env.DB_NAME ?? 'atm';
  if (!/^\w+$/.test(database)) {
    throw new Error('DB_NAME may only contain letters, numbers and underscores.');
  }

  const config = {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
  };

  // Create the database if we are allowed to. A limited user (e.g. the Docker one) cannot,
  // but then the database already exists, so a permission error is safe to ignore.
  const admin = await mysql.createConnection(config);
  try {
    await admin.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4`);
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code !== 'ER_DBACCESS_DENIED_ERROR' && code !== 'ER_SPECIFIC_ACCESS_DENIED_ERROR') throw err;
  } finally {
    await admin.end();
  }

  pool = mysql.createPool({ ...config, database, connectionLimit: 10 });
  await pool.query(`
    CREATE TABLE IF NOT EXISTS customers (
      id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      account_number  CHAR(10)        NOT NULL,
      name            VARCHAR(100)    NOT NULL,
      email           VARCHAR(254)    NOT NULL,
      email_lower     VARCHAR(254)    NOT NULL,
      pin_hash        VARCHAR(255)    NOT NULL,
      balance_cents   BIGINT UNSIGNED NOT NULL DEFAULT 0,
      failed_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
      locked          TINYINT(1)      NOT NULL DEFAULT 0,
      created_at      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT uq_account_number UNIQUE (account_number),
      CONSTRAINT uq_email_lower UNIQUE (email_lower)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
}

export async function closeDb(): Promise<void> {
  await pool?.end();
  pool = undefined;
}
