import type { InventoryCurrency } from './inventory';
import type { OfficialConfigurationContext } from './official-configuration';

export type CurrencyDenomination = keyof InventoryCurrency;
export type CurrencyOperation = 'add' | 'spend';

export const CURRENCY_DENOMINATIONS: readonly CurrencyDenomination[] = ['pp', 'gp', 'ep', 'sp', 'cp'];

export function applyCurrencyTransaction(currency: InventoryCurrency, operation: CurrencyOperation, denomination: CurrencyDenomination, amount: number, configuration: OfficialConfigurationContext): InventoryCurrency {
  const values = Object.fromEntries(CURRENCY_DENOMINATIONS.map((key) => [key, configuration.currencies[key]?.copperValue])) as Record<CurrencyDenomination, number | undefined>;
  if (CURRENCY_DENOMINATIONS.some((key) => values[key] === undefined)) throw new Error('Official currency configuration is incomplete. Repair or download the Foundry sources again.');
  const value = amount * values[denomination]!;
  if (!Number.isSafeInteger(amount) || amount <= 0 || !Number.isSafeInteger(value)) throw new Error('Enter a positive whole number of coins within the supported range.');
  if (CURRENCY_DENOMINATIONS.some((key) => !Number.isSafeInteger(currency[key]) || currency[key] < 0)) throw new Error('Currency balance is invalid.');
  const result = { ...currency };
  if (operation === 'add') {
    result[denomination] += amount;
    if (!Number.isSafeInteger(result[denomination])) throw new Error('Enter a positive whole number of coins within the supported range.');
    return result;
  }

  const total = CURRENCY_DENOMINATIONS.reduce((sum, key) => sum + result[key] * values[key]!, 0);
  if (!Number.isSafeInteger(total)) throw new Error('Currency balance exceeds the supported range.');
  if (total < value) throw new Error('Insufficient currency.');

  let remaining = value;
  const targetIndex = CURRENCY_DENOMINATIONS.indexOf(denomination);
  for (const key of CURRENCY_DENOMINATIONS.slice(targetIndex)) {
    const spent = Math.min(result[key], Math.floor(remaining / values[key]!));
    result[key] -= spent;
    remaining -= spent * values[key]!;
  }
  if (remaining === 0) return result;

  // Break the smallest available coin that can cover the remainder. Return
  // change in the requested denomination and smaller coins.
  for (let index = CURRENCY_DENOMINATIONS.length - 1; index >= 0; index--) {
    const key = CURRENCY_DENOMINATIONS[index]!;
    if (values[key]! <= remaining || result[key] === 0) continue;
    result[key] -= 1;
    let change = values[key]! - remaining;
    for (const smaller of CURRENCY_DENOMINATIONS.slice(targetIndex)) {
      const count = Math.floor(change / values[smaller]!);
      result[smaller] += count;
      change -= count * values[smaller]!;
    }
    return result;
  }
  throw new Error('Currency could not be converted.');
}
