-- Created by Deekay1085
-- The server creates this automatically on startup; this file is for reference / manual setup.
CREATE DATABASE IF NOT EXISTS atm CHARACTER SET utf8mb4;
USE atm;

CREATE TABLE IF NOT EXISTS customers (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_number  CHAR(10)        NOT NULL,
  name            VARCHAR(100)    NOT NULL,
  email           VARCHAR(254)    NOT NULL,
  email_lower     VARCHAR(254)    NOT NULL,           -- for case-insensitive uniqueness
  pin_hash        VARCHAR(255)    NOT NULL,           -- never the plain PIN
  balance_cents   BIGINT UNSIGNED NOT NULL DEFAULT 0, -- money kept as integer cents
  failed_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  locked          TINYINT(1)      NOT NULL DEFAULT 0,
  created_at      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_account_number UNIQUE (account_number),
  CONSTRAINT uq_email_lower UNIQUE (email_lower)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
