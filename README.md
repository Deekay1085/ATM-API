<!-- Created by Deekay1085 -->
# Aucrada ATM API (React + TypeScript + MySQL)

Node/Express + TypeScript REST API backed by MySQL, with a React + TypeScript (Vite) client.

## Requirements
- Node.js 20.6 or newer
- Docker Desktop (easiest way to get MySQL 8) or a local MySQL 8 server

client/src/App.tsx has the Register form and the ATM form (balance, deposit, withdraw).
client/src/api.ts handles the calls to the backend.
client/src/main.tsx and client/src/styles.css start the app and style it.

## 1. Start MySQL
    docker compose up -d db

(Using your own MySQL instead? Create a database and edit `server/.env`.)
If port 3306 is already used on your machine, change `"3306:3306"` to `"3307:3306"` in `docker-compose.yml` and set `DB_PORT=3307`.

## 2. Start the API
    cd server
    npm install
    cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
    npm run dev                 # http://localhost:3000/health

The table is created automatically on startup.

## 3. Start the React client
    cd client
    npm install
    cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
    npm run dev                 # http://localhost:5173

## 4. Run the tests
With MySQL running and `server/.env` in place:

    cd server
    npm test

The tests use unique emails per run. Point `DB_NAME` at a separate database if you want to keep test data away from real data.

## Endpoints
| Method | Path | Description |
|---|---|---|
| GET | /health | Health check |
| POST | /customers | Register a customer |
| GET | /accounts/:accountNumber/balance | Check balance |
| POST | /accounts/:accountNumber/deposit | Deposit |
| POST | /accounts/:accountNumber/withdraw | Withdraw |

Every account request needs the PIN in the `X-PIN` header.

## Design notes
- Account numbers are random unique 10-digit strings; the balance starts at 0.00.
- Money is stored as integer cents (BIGINT) and returned as strings with 2 decimals (0.1 + 0.2 = "0.30").
- PINs are hashed with scrypt and never returned.
- Email uniqueness ignores case (UNIQUE index on a lowercased copy).
- Each account request runs in a transaction with `SELECT ... FOR UPDATE`, so concurrent requests cannot race the PIN counter or the balance.
- 3rd wrong PIN in a row locks the account (423 ACCOUNT_LOCKED, even with the right PIN afterwards); a correct PIN resets the count. Attempts are saved even though the request fails.
- Check order: account exists, then locked, then PIN, then amount.
- Withdrawals must be multiples of R10 and cannot exceed the balance; failed requests never change the balance.
