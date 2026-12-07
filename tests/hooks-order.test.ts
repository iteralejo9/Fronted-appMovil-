/**
 * Orden de los hooks («Rendered fewer hooks than expected»).
 *
 * El proyecto no tiene un renderizador de React Native para pruebas (jest-expo / testing-library), así que:
 *  1. Una comprobación estática recorre todos los componentes y hooks de src/ y app/ con el AST de TypeScript
 *     y rechaza hooks después de un return, dentro de condiciones, bucles o callbacks, o fuera de componentes.
 *  2. Un arnés mínimo transpila los componentes reales, sustituye `react` por uno que cuenta los hooks de cada
 *     render y los vuelve a renderizar al cambiar de sesión, de empresa, de rol y al cerrar sesión: React exige
 *     el mismo número y orden de hooks en cada render de un mismo componente.
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '..');

// ───────────────────────── 1. Comprobación estática ─────────────────────────

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !name.endsWith('.d.ts') ? [path] : [];
  });
}

const isHookName = (name: string) => /^use[A-Z0-9]/.test(name);
const isComponentName = (name: string) => /^[A-Z]/.test(name);
type Fn = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction | ts.MethodDeclaration | ts.AccessorDeclaration | ts.ConstructorDeclaration;
const isFn = (n: ts.Node): n is Fn => ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n) || ts.isAccessor(n) || ts.isConstructorDeclaration(n);

function fnName(fn: Fn): string | undefined {
  if (ts.isFunctionDeclaration(fn)) return fn.name?.text ?? 'default'; // `export default function () {}` es un componente
  let p: ts.Node = fn.parent;
  if (ts.isCallExpression(p)) p = p.parent; // memo(() => …), forwardRef(…)
  if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) return p.name.text;
  if (ts.isFunctionExpression(fn) && fn.name) return fn.name.text;
  return undefined;
}

function hookName(call: ts.CallExpression): string | undefined {
  const e = call.expression;
  if (ts.isIdentifier(e) && isHookName(e.text)) return e.text;
  if (ts.isPropertyAccessExpression(e) && isHookName(e.name.text)) return e.name.text;
  return undefined;
}

/** ¿El paso de `parent` a `child` es condicional (sólo se ejecuta a veces)? */
function conditional(parent: ts.Node, child: ts.Node): string | undefined {
  if (ts.isIfStatement(parent) && child !== parent.expression) return 'dentro de un if';
  if (ts.isConditionalExpression(parent) && child !== parent.condition) return 'dentro de un operador ?:';
  if (ts.isBinaryExpression(parent) && child === parent.right && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(parent.operatorToken.kind)) return 'después de &&, || o ??';
  if (ts.isIterationStatement(parent, false)) return 'dentro de un bucle';
  if (ts.isCaseClause(parent) || ts.isDefaultClause(parent)) return 'dentro de un switch';
  if (ts.isCatchClause(parent)) return 'dentro de un catch';
  return undefined;
}

function returnsBefore(fn: Fn, pos: number): ts.ReturnStatement | undefined {
  let found: ts.ReturnStatement | undefined;
  const visit = (n: ts.Node) => {
    if (found || n.pos >= pos) return;
    if (n !== fn && isFn(n)) return; // los return de callbacks internos no cuentan
    if (ts.isReturnStatement(n) && n.end <= pos) { found = n; return; }
    ts.forEachChild(n, visit);
  };
  if (fn.body) ts.forEachChild(fn.body, visit);
  return found;
}

export function hookViolations(file: string, text: string): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: string[] = [];
  const where = (n: ts.Node) => `${relative(root, file).replaceAll('\\', '/')}:${source.getLineAndCharacterOfPosition(n.getStart(source)).line + 1}`;
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n)) {
      const hook = hookName(n);
      if (hook) {
        let child: ts.Node = n, parent: ts.Node = n.parent, reason: string | undefined;
        while (parent && !isFn(parent)) { reason ??= conditional(parent, child); child = parent; parent = parent.parent; }
        const name = parent ? fnName(parent as Fn) : undefined;
        if (!parent) out.push(`${where(n)} ${hook} fuera de un componente o hook`);
        else if (!name || !(isComponentName(name) || isHookName(name))) out.push(`${where(n)} ${hook} dentro de un callback o de una función que no es componente ni hook`);
        else if (reason) out.push(`${where(n)} ${hook} en ${name}: ${reason}`);
        else { const r = returnsBefore(parent as Fn, n.getStart(source)); if (r) out.push(`${where(n)} ${hook} en ${name}: después del return de la línea ${source.getLineAndCharacterOfPosition(r.getStart(source)).line + 1}`); }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(source);
  return out;
}

test('estático: ningún componente llama hooks después de un return, en condiciones, bucles o callbacks', () => {
  const files = [...sourceFiles(join(root, 'src')), ...sourceFiles(join(root, 'app'))];
  assert.ok(files.length > 20);
  const violations = files.flatMap(f => hookViolations(f, readFileSync(f, 'utf8')));
  assert.deepEqual(violations, []);
});

test('estático: el detector encuentra el error de la versión anterior de Dashboard', () => {
  const before = `export function Dashboard() {
    const s = useSession(); const [a] = useState(null);
    if (!s.authenticated || !s.company) return null;
    const pendingWork = usePendingWorkOrders(s.company?.id);
    return null;
  }`;
  assert.equal(hookViolations(join(root, 'src', 'x.tsx'), before).length, 1);
  assert.match(hookViolations(join(root, 'src', 'x.tsx'), before)[0], /usePendingWorkOrders en Dashboard: después del return/);
  const conditionalHook = `export function A({ on }: { on: boolean }) { if (on) { useEffect(() => {}); } const x = on && useMemo(() => 1, []); return null; }`;
  assert.equal(hookViolations(join(root, 'src', 'x.tsx'), conditionalHook).length, 2);
  const fine = `export function A() { const [v, setV] = useState(0); const cb = useCallback(() => setV(1), []); if (!v) return null; return null; }
    export const useThing = () => useContext(Ctx);`;
  assert.deepEqual(hookViolations(join(root, 'src', 'x.tsx'), fine), []);
});

// ───────────────────────── 2. Arnés de render ─────────────────────────

type Instance = { slots: unknown[]; hooks: string[]; focus: (() => unknown)[] };
let current: Instance | null = null;
function hook(name: string) {
  if (!current) throw new Error(`${name} llamado fuera de un render`);
  current.hooks.push(name);
  return current.hooks.length - 1;
}
function slot<T>(k: number, init: () => T): T {
  const i = current!;
  if (!(k in i.slots)) i.slots[k] = init();
  return i.slots[k] as T;
}
type Ctx = { current: unknown; Provider: string; Consumer: string };
const FakeReact: Record<string, unknown> = {
  useState(init: unknown) {
    const k = hook('useState'), i = current!;
    const value = slot(k, () => typeof init === 'function' ? (init as () => unknown)() : init);
    return [value, (v: unknown) => { i.slots[k] = typeof v === 'function' ? (v as (x: unknown) => unknown)(i.slots[k]) : v; }];
  },
  useReducer(reducer: (s: unknown, a: unknown) => unknown, init: unknown) {
    const k = hook('useReducer'), i = current!;
    return [slot(k, () => init), (a: unknown) => { i.slots[k] = reducer(i.slots[k], a); }];
  },
  useRef(init: unknown) { return slot(hook('useRef'), () => ({ current: init })); },
  useEffect() { hook('useEffect'); },
  useLayoutEffect() { hook('useLayoutEffect'); },
  useInsertionEffect() { hook('useInsertionEffect'); },
  useMemo(f: () => unknown) { hook('useMemo'); return f(); },
  useCallback(f: unknown) { hook('useCallback'); return f; },
  useContext(ctx: Ctx) { hook('useContext'); return ctx.current; },
  useSyncExternalStore(_subscribe: unknown, get: () => unknown) { hook('useSyncExternalStore'); return get(); },
  useId() { hook('useId'); return 'id'; },
  useImperativeHandle() { hook('useImperativeHandle'); },
  useDebugValue() { hook('useDebugValue'); },
  useDeferredValue(v: unknown) { hook('useDeferredValue'); return v; },
  useTransition() { hook('useTransition'); return [false, (f: () => void) => f()]; },
  createContext(value: unknown): Ctx { return { current: value, Provider: 'Provider', Consumer: 'Consumer' }; },
  createElement: () => null, cloneElement: () => null, isValidElement: () => false,
  Fragment: 'Fragment', memo: (x: unknown) => x, forwardRef: (x: unknown) => x, lazy: (x: unknown) => x,
  Children: { map: () => [], forEach: () => {}, toArray: () => [], count: () => 0, only: () => null },
};
FakeReact.default = FakeReact;
FakeReact.__esModule = true;

/** Cualquier paquete nativo (react-native, expo-*, reanimated…): un objeto que acepta cualquier uso. */
const anything: any = new Proxy(function () {}, {
  get: (_t, p) => p === '__esModule' ? true : p === Symbol.toPrimitive ? () => '' : p === 'then' ? undefined : anything,
  apply: () => anything,
  construct: () => anything,
});

// Sesión, empresa y API controladas por la prueba.
const sessionContext = FakeReact.createContext as (v: unknown) => Ctx;
const sessionCtx = sessionContext(null);
let revision = 1;
let accessResponse: unknown = null;
const api = {
  __esModule: true, configurationError: '',
  session: { request: async (path: string) => path.endsWith('/me/access') ? accessResponse : path.endsWith('/work-orders') ? [] : path === '/auth/me' ? { email: 'a@a.test' } : [] },
};
const contextModule = { __esModule: true, useSession: () => (FakeReact.useContext as (c: Ctx) => unknown)(sessionCtx), currentContextRevision: () => revision, Provider: () => null };
const expoRouter = {
  __esModule: true, router: anything, Stack: anything, Link: anything,
  useFocusEffect: (cb: () => unknown) => { hook('useFocusEffect'); current!.focus.push(cb); },
  useLocalSearchParams: () => { hook('useLocalSearchParams'); return {}; },
  useRouter: () => { hook('useRouter'); return anything; },
};

const stubs: Record<string, unknown> = {
  [join(root, 'src', 'api.ts')]: api,
  [join(root, 'src', 'context.tsx')]: contextModule,
};
const bare: Record<string, unknown> = {
  react: FakeReact,
  'react/jsx-runtime': { __esModule: true, jsx: () => null, jsxs: () => null, Fragment: 'Fragment' },
  'expo-router': expoRouter,
};
const cache = new Map<string, unknown>();

function resolveFile(from: string, spec: string) {
  const base = resolve(dirname(from), spec);
  for (const candidate of [base, base + '.ts', base + '.tsx', join(base, 'index.ts'), join(base, 'index.tsx')]) if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  throw new Error(`No se encontró ${spec} desde ${from}`);
}

function load(file: string): any {
  if (file in stubs) return stubs[file];
  if (cache.has(file)) return cache.get(file);
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  const module = { exports: {} as Record<string, unknown> };
  cache.set(file, module.exports);
  const require = (spec: string) => spec.startsWith('.') ? load(resolveFile(file, spec)) : spec in bare ? bare[spec] : anything;
  new Function('require', 'exports', 'module', outputText)(require, module.exports, module);
  cache.set(file, module.exports);
  return module.exports;
}

function mount(Component: (props: any) => unknown, props: Record<string, unknown> = {}) {
  const instance: Instance = { slots: [], hooks: [], focus: [] };
  const renders: string[][] = [];
  const render = (label: string) => {
    instance.hooks = []; instance.focus = []; current = instance;
    try { Component(props); } finally { current = null; }
    renders.push([label, ...instance.hooks]);
    return instance.hooks.length;
  };
  /** Ejecuta los useFocusEffect del último render (cargan el acceso) y espera sus promesas. */
  const focus = async () => { for (const f of instance.focus) { const cleanup = (f as () => unknown)(); if (typeof cleanup === 'function') cleanup(); } await new Promise(r => setTimeout(r, 0)); };
  const assertStable = () => {
    const [first, ...rest] = renders;
    for (const r of rest) assert.deepEqual(r.slice(1), first.slice(1), `Hooks distintos en «${r[0]}» respecto de «${first[0]}»`);
  };
  return { render, focus, assertStable };
}

const company = (id: string) => ({ id, name: 'Empresa ' + id });
const state = (patch: Record<string, unknown>) => ({ ready: true, authenticated: true, notice: '', company: company('A'), email: 'a@a.test', setCompany() {}, login: async () => {}, logout: async () => {}, ...patch });
const ownerAccess = (id: string) => ({ companyId: id, membershipId: 'm', permissions: ['orders.create', 'inventory.read', 'workorders.read', 'orders.read', 'orders.deliver', 'payments.create', 'members.read'], areas: [] });
const bodegaAccess = (id: string) => ({ companyId: id, membershipId: 'm', permissions: [], areas: [{ id: 'v', systemKey: 'VIDRIO', permissions: ['workorders.read', 'workorders.update'] }] });

/** Sesión → rol dueño → rol Bodega con insignia → otra empresa → cambiar empresa → cerrar sesión → arrancar → volver a entrar. */
async function sessionJourney(Component: (props: any) => unknown, alertsStore: { set(p: Record<string, unknown>): void; clear(): void }) {
  const ui = mount(Component);
  sessionCtx.current = state({}); accessResponse = ownerAccess('A'); alertsStore.clear();
  ui.render('sesión iniciada, empresa A');
  await ui.focus(); ui.render('acceso de dueño cargado');
  accessResponse = bodegaAccess('A'); alertsStore.set({ companyId: 'A', pending: 3, askPermission: true });
  await ui.focus(); ui.render('rol Bodega con 3 comandas por hacer');
  revision++; sessionCtx.current = state({ company: company('B') }); accessResponse = ownerAccess('B'); alertsStore.clear();
  ui.render('cambio a la empresa B');
  await ui.focus(); ui.render('acceso de B cargado');
  revision++; sessionCtx.current = state({ company: null });
  ui.render('cambiar empresa (sin empresa)');
  revision++; sessionCtx.current = state({ authenticated: false, company: null, email: undefined });
  ui.render('sesión cerrada');
  sessionCtx.current = state({ ready: false, authenticated: false, company: null });
  ui.render('arranque, sesión sin restaurar');
  revision++; sessionCtx.current = state({}); accessResponse = bodegaAccess('A'); alertsStore.set({ companyId: 'A', pending: 0 });
  ui.render('vuelve a entrar');
  await ui.focus(); ui.render('acceso de Bodega cargado');
  ui.assertStable();
}

test('render: Dashboard ejecuta los mismos hooks al cambiar de sesión, empresa y rol y al cerrar sesión', async () => {
  const screens = load(join(root, 'src', 'screens.tsx'));
  const { alertsStore } = load(join(root, 'src', 'work-order-alerts-native.tsx'));
  await sessionJourney(screens.Dashboard, alertsStore);
});

test('render: el vigilante de comandas ejecuta los mismos hooks en cualquier sesión y rol', async () => {
  const native = load(join(root, 'src', 'work-order-alerts-native.tsx'));
  await sessionJourney(native.WorkOrderAlerts, native.alertsStore);
});

test('render: Empresas y Nueva empresa ejecutan los mismos hooks al cerrar sesión', async () => {
  const screens = load(join(root, 'src', 'screens.tsx'));
  const { alertsStore } = load(join(root, 'src', 'work-order-alerts-native.tsx'));
  await sessionJourney(screens.Companies, alertsStore);
  await sessionJourney(screens.CreateCompany, alertsStore);
});

test('render: el arnés detecta un hook después de un return temprano', () => {
  const Broken = () => { const s = (FakeReact.useContext as (c: Ctx) => any)(sessionCtx); if (!s.authenticated) return null; (FakeReact.useState as (v: unknown) => unknown)(0); return null; };
  const ui = mount(Broken);
  sessionCtx.current = state({}); ui.render('con sesión');
  sessionCtx.current = state({ authenticated: false }); ui.render('sin sesión');
  assert.throws(() => ui.assertStable(), /Hooks distintos en «sin sesión»/);
});
