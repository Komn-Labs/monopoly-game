/** Money as players read it: $1,500, or −$40 below zero. */
export function formatMoney(amount: number): string {
  const digits = Math.abs(amount).toLocaleString("en-US");
  return amount < 0 ? `−$${digits}` : `$${digits}`;
}

/** A change in money, always signed: +$200, −$14. */
export function formatChange(amount: number): string {
  return amount >= 0 ? `+${formatMoney(amount)}` : formatMoney(amount);
}
