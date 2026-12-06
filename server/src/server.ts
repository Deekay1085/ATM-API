// Created by Deekay1085
import { createApp } from './app.js';
import { initDb } from './db.js';

const port = Number(process.env.PORT ?? 3000);

async function main(): Promise<void> {
  await initDb();
  createApp().listen(port, () => console.log(`ATM API listening on http://localhost:${port}`));
}

main().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
