import { describe, expect, it } from 'vitest';
import { evaluateDeterministicFormula, isDeterministicFormulaSyntax, MAX_FORMULA_DEPTH, MAX_FORMULA_LENGTH, MAX_FORMULA_TOKENS, parseDeterministicFormula } from '../src/foundry-deterministic-formula';
import { isSupportedSourceResourceMaximumSyntax, resolveSourceResourceMaximum } from '../src/source-resource-maximum';

describe('bounded deterministic formulas', () => {
  it('evaluates decimal arithmetic, unary signs, exponentiation, and functions', () => {
    expect(evaluateDeterministicFormula('round(max(1, 1.5) + 2 ** 3 / 2)').value).toBe(6);
    expect(evaluateDeterministicFormula('abs(-2) + ceil(.2) + floor(1.9) + min(3, 4) + 5 % 2').value).toBe(8);
    expect(evaluateDeterministicFormula('2 ** 3 ** 2').value).toBe(512);
  });

  it('keeps syntax preflight separate from context evaluation', () => {
    expect(isDeterministicFormulaSyntax('1/(@prof-1)', (path) => path === 'prof')).toBe(true);
    expect(isSupportedSourceResourceMaximumSyntax('1/(@prof-1)')).toBe(true);
    expect(resolveSourceResourceMaximum('1/(@prof-1)', { proficiencyBonus: 2 })).toEqual({ value: 1 });
    expect(resolveSourceResourceMaximum('max(1,@abilities.wis.mod)', { abilities: { wis: { modifier: 3 } } as never })).toEqual({ value: 3 });
    expect(resolveSourceResourceMaximum('@item.uses.spent', { itemUses: { current: 1, maximum: 3 } })).toEqual({ value: 2 });
  });

  it('rejects unresolved, unsafe, malformed, and unbounded expressions', () => {
    for (const formula of ['1d4', '@foo', '1/0', '1%0', '2 ** 1024', 'Math.max(1,2)', '1 + * 2', 'max()', '1e3', '1;alert(1)']) {
      expect(evaluateDeterministicFormula(formula).diagnostic, formula).toBeDefined();
    }
    expect(isSupportedSourceResourceMaximumSyntax('@foo')).toBe(false);
    expect(isSupportedSourceResourceMaximumSyntax('1d4')).toBe(false);
    expect(parseDeterministicFormula('1'.repeat(MAX_FORMULA_LENGTH + 1)).diagnostic).toBeDefined();
    expect(parseDeterministicFormula(Array(MAX_FORMULA_TOKENS + 2).fill('1').join('+')).diagnostic).toBeDefined();
    expect(parseDeterministicFormula('('.repeat(MAX_FORMULA_DEPTH + 1) + '1' + ')'.repeat(MAX_FORMULA_DEPTH + 1)).diagnostic).toBeDefined();
    expect(resolveSourceResourceMaximum('@foo', {})).toEqual({ diagnostic: 'Unsupported or unresolved resource maximum @foo.' });
  });
});
