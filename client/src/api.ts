// Created by Deekay1085
const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export interface Customer {
  account_number: string;
  name: string;
  email: string;
  balance: string;
}

export interface BalanceResponse {
  account_number: string;
  balance: string;
}

interface ApiOptions {
  method?: 'GET' | 'POST';
  pin?: string;
  body?: unknown;
}

export async function api<T>(path: string, { method = 'GET', pin, body }: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (pin) headers['X-PIN'] = pin;

  const res = await fetch(API_URL + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message ?? 'Request failed');
  return data as T;
}
