export interface AccountEntry {
  id: string;
  email: string;
  token: string;
}

const ACCOUNTS_KEY = 'blue_accounts';
const ACTIVE_KEY = 'blue_active_account_id';

export function getAccounts(): AccountEntry[] {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) ?? '[]') as AccountEntry[];
  } catch {
    return [];
  }
}

export function getActiveAccount(): AccountEntry | null {
  const accounts = getAccounts();
  const activeId = localStorage.getItem(ACTIVE_KEY);
  return accounts.find((a) => a.id === activeId) ?? accounts[0] ?? null;
}

export function addAccount(account: AccountEntry): void {
  const accounts = getAccounts().filter((a) => a.id !== account.id);
  accounts.push(account);
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  localStorage.setItem(ACTIVE_KEY, account.id);
}

export function switchAccount(id: string): void {
  localStorage.setItem(ACTIVE_KEY, id);
}

export function removeAccount(id: string): void {
  const accounts = getAccounts().filter((a) => a.id !== id);
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  const active = localStorage.getItem(ACTIVE_KEY);
  if (active === id) {
    localStorage.setItem(ACTIVE_KEY, accounts[0]?.id ?? '');
  }
}
