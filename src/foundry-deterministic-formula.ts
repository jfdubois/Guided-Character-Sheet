/** Bounded arithmetic subset used by supported Foundry source formulas. */
export const MAX_FORMULA_LENGTH = 512;
export const MAX_FORMULA_TOKENS = 128;
export const MAX_FORMULA_DEPTH = 32;

export type FormulaNode =
  | { kind: 'number'; value: number }
  | { kind: 'reference'; path: string }
  | { kind: 'unary'; operator: '+' | '-'; operand: FormulaNode }
  | { kind: 'binary'; operator: string; left: FormulaNode; right: FormulaNode }
  | { kind: 'call'; name: string; args: FormulaNode[] };
export type FormulaResult<T> = { value: T; diagnostic?: never } | { value?: never; diagnostic: string };
type Token = { text: string; kind: 'number' | 'reference' | 'name' | 'symbol' };
const functions = new Set(['abs', 'ceil', 'floor', 'round', 'min', 'max']);

export function parseDeterministicFormula(formula: string): FormulaResult<FormulaNode> {
  if (formula.length > MAX_FORMULA_LENGTH) return { diagnostic: 'Formula exceeds length limit.' };
  const tokens: Token[] = [];
  const pattern = /(?:\d+(?:\.\d*)?|\.\d+)|(?:@prof(?=-\d+(?![A-Za-z0-9_.-]))|@[A-Za-z0-9_.-]+)|(?:[A-Za-z]+)|(?:\*\*|[()+\-*/%,])/y;
  let offset = 0;
  while (offset < formula.length) {
    if (/\s/.test(formula[offset]!)) { offset += 1; continue; }
    pattern.lastIndex = offset;
    const match = pattern.exec(formula);
    if (match === null) return { diagnostic: 'Unsupported formula token.' };
    const text = match[0];
    tokens.push({ text, kind: text.startsWith('@') ? 'reference' : /^(?:\d|\.)/.test(text) ? 'number' : /^[A-Za-z]/.test(text) ? 'name' : 'symbol' });
    if (tokens.length > MAX_FORMULA_TOKENS) return { diagnostic: 'Formula exceeds token limit.' };
    offset = pattern.lastIndex;
  }
  let index = 0;
  let depth = 0;
  const expression = (minimum = 0): FormulaNode | undefined => {
    if (++depth > MAX_FORMULA_DEPTH) return undefined;
    let left = primary();
    if (left === undefined) { depth -= 1; return undefined; }
    while (index < tokens.length) {
      const operator = tokens[index]!.text;
      const precedence = operator === '+' || operator === '-' ? 1 : operator === '*' || operator === '/' || operator === '%' ? 2 : operator === '**' ? 3 : 0;
      if (precedence < minimum || precedence === 0) break;
      index += 1;
      const right = expression(precedence + (operator === '**' ? 0 : 1));
      if (right === undefined) { depth -= 1; return undefined; }
      left = { kind: 'binary', operator, left, right };
    }
    depth -= 1;
    return left;
  };
  const primary = (): FormulaNode | undefined => {
    const token = tokens[index++];
    if (token === undefined) return undefined;
    if (token.text === '+' || token.text === '-') {
      const operand = expression(4);
      return operand === undefined ? undefined : { kind: 'unary', operator: token.text, operand };
    }
    if (token.text === '(') {
      const node = expression();
      return node !== undefined && tokens[index++]?.text === ')' ? node : undefined;
    }
    if (token.kind === 'number') {
      const value = Number(token.text);
      return Number.isFinite(value) ? { kind: 'number', value } : undefined;
    }
    if (token.kind === 'reference') return { kind: 'reference', path: token.text.slice(1) };
    const name = token.text.toLowerCase();
    if (token.kind !== 'name' || !functions.has(name) || tokens[index++]?.text !== '(') return undefined;
    const args: FormulaNode[] = [];
    while (index < tokens.length && tokens[index]!.text !== ')') {
      const arg = expression();
      if (arg === undefined) return undefined;
      args.push(arg);
      if (tokens[index]?.text === ',') index += 1;
      else if (tokens[index]?.text !== ')') return undefined;
    }
    return args.length > 0 && tokens[index++]?.text === ')' ? { kind: 'call', name, args } : undefined;
  };
  const node = expression();
  return node !== undefined && index === tokens.length ? { value: node } : { diagnostic: 'Unsupported formula syntax or nesting limit.' };
}

/** Validate structure and allowed paths without evaluating invented reference values. */
export function isDeterministicFormulaSyntax(formula: string, allowReference: (path: string) => boolean): boolean {
  const parsed = parseDeterministicFormula(formula);
  const visit = (node: FormulaNode): boolean => node.kind === 'reference' ? allowReference(node.path)
    : node.kind === 'unary' ? visit(node.operand)
      : node.kind === 'binary' ? visit(node.left) && visit(node.right)
        : node.kind === 'call' ? node.args.every(visit) : true;
  return parsed.value !== undefined && visit(parsed.value);
}

export function evaluateDeterministicFormula(formula: string, resolveReference: (path: string) => number | undefined = () => undefined): FormulaResult<number> {
  const parsed = parseDeterministicFormula(formula);
  if (parsed.value === undefined) return { diagnostic: parsed.diagnostic };
  const evaluate = (node: FormulaNode): number | undefined => {
    if (node.kind === 'number') return node.value;
    if (node.kind === 'reference') {
      const value = resolveReference(node.path);
      return value !== undefined && Number.isFinite(value) ? value : undefined;
    }
    if (node.kind === 'unary') {
      const value = evaluate(node.operand);
      return value === undefined ? undefined : node.operator === '-' ? -value : value;
    }
    if (node.kind === 'binary') {
      const left = evaluate(node.left);
      const right = evaluate(node.right);
      if (left === undefined || right === undefined || (node.operator === '/' || node.operator === '%') && right === 0) return undefined;
      const result = node.operator === '+' ? left + right : node.operator === '-' ? left - right : node.operator === '*' ? left * right
        : node.operator === '/' ? left / right : node.operator === '%' ? left % right : left ** right;
      return Number.isFinite(result) ? result : undefined;
    }
    const args = node.args.map(evaluate);
    if (args.some((value) => value === undefined)) return undefined;
    const values = args as number[];
    if (['abs', 'ceil', 'floor', 'round'].includes(node.name) && values.length !== 1) return undefined;
    const result = node.name === 'abs' ? Math.abs(values[0]!) : node.name === 'ceil' ? Math.ceil(values[0]!)
      : node.name === 'floor' ? Math.floor(values[0]!) : node.name === 'round' ? Math.round(values[0]!)
        : node.name === 'min' ? Math.min(...values) : Math.max(...values);
    return Number.isFinite(result) ? result : undefined;
  };
  const value = evaluate(parsed.value);
  return value === undefined || !Number.isFinite(value) ? { diagnostic: 'Unsupported or unresolved formula value.' } : { value };
}
