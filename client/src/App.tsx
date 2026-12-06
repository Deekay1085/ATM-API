// Created by Deekay1085
import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { api } from './api';
import type { BalanceResponse, Customer } from './api';

interface Message {
  ok: boolean;
  text: string;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong';
}

function Register({ onDone }: { onDone: (accountNumber: string) => void }) {
  const [form, setForm] = useState({ name: '', email: '', pin: '' });
  const [msg, setMsg] = useState<Message | null>(null);
  const set = (key: keyof typeof form) => (e: ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [key]: e.target.value });

  async function submit() {
    try {
      const acc = await api<Customer>('/customers', { method: 'POST', body: form });
      setMsg({ ok: true, text: `Account created: ${acc.account_number}` });
      onDone(acc.account_number);
    } catch (err) {
      setMsg({ ok: false, text: errorText(err) });
    }
  }

  return (
    <section className="card">
      <h2>Register</h2>
      <input placeholder="Name" value={form.name} onChange={set('name')} />
      <input placeholder="Email" value={form.email} onChange={set('email')} />
      <input placeholder="4-digit PIN" type="password" maxLength={4} value={form.pin} onChange={set('pin')} />
      <button onClick={submit}>Create account</button>
      {msg && <p className={msg.ok ? 'ok' : 'err'}>{msg.text}</p>}
    </section>
  );
}

function Atm({ initialAccount }: { initialAccount: string }) {
  const [account, setAccount] = useState(initialAccount);
  const [pin, setPin] = useState('');
  const [amount, setAmount] = useState('');
  const [msg, setMsg] = useState<Message | null>(null);

  async function run(kind: 'balance' | 'deposit' | 'withdraw') {
    try {
      const path = `/accounts/${account}/${kind}`;
      const data =
        kind === 'balance'
          ? await api<BalanceResponse>(path, { pin })
          : await api<BalanceResponse>(path, { method: 'POST', pin, body: { amount: Number(amount) } });
      setMsg({ ok: true, text: `Balance: R${data.balance}` });
    } catch (err) {
      setMsg({ ok: false, text: errorText(err) });
    }
  }

  return (
    <section className="card">
      <h2>ATM</h2>
      <input placeholder="Account number" value={account} onChange={(e) => setAccount(e.target.value)} />
      <input placeholder="PIN" type="password" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value)} />
      <input placeholder="Amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <div className="row">
        <button onClick={() => run('balance')}>Balance</button>
        <button onClick={() => run('deposit')}>Deposit</button>
        <button onClick={() => run('withdraw')}>Withdraw</button>
      </div>
      {msg && <p className={msg.ok ? 'ok' : 'err'}>{msg.text}</p>}
    </section>
  );
}

export default function App() {
  const [account, setAccount] = useState('');
  return (
    <main>
      <h1>ATM</h1>
      <Register onDone={setAccount} />
      <Atm key={account} initialAccount={account} />
    </main>
  );
}
