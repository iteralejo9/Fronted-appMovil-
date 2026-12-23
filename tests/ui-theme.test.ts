import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  areaChipColors, areas, buttonColors, financialChips, operationalChips, stockChips, contrastRatio, palettes, parsePreference, resolveScheme, segmentLabel,
  selectableColors, sizes, statusTones, toneColors, touchSlop, type, type AreaKey, type Scheme, type Tone,
} from '../src/ui/theme.ts';
import { TAB_ROUTES, isTabRoot, roleKind, routePath, screenTitle, tabForPath, tabsForAccess, tabsForRole } from '../src/ui/tabs.ts';
import type { Access } from '../src/access.ts';

const SCHEMES: Scheme[] = ['light', 'dark'];
const AA = 4.5;

test('colores de la guía, tal cual', () => {
  assert.deepEqual(
    { ...palettes.light, overlay: undefined },
    { background: '#F6F7F8', surface: '#FFFFFF', text: '#0F1F24', textMuted: '#5B6B70', border: '#E3E8EA', primary: '#0B6E70', primaryText: '#0B6E70', onPrimary: '#FFFFFF', primarySoft: '#E3F1F0', overlay: undefined },
  );
  const d = palettes.dark;
  assert.deepEqual([d.background, d.surface, d.border, d.text, d.textMuted, d.primaryText], ['#0E1517', '#172124', '#2A393E', '#E8EEF0', '#9AABB0', '#5CC8C6']);
  assert.deepEqual(statusTones, { warning: { bg: '#FDF1DC', fg: '#8A5300' }, danger: { bg: '#FDE7E4', fg: '#A8321F' }, success: { bg: '#DFF3E7', fg: '#1B6B3A' } });
  assert.deepEqual(Object.fromEntries(Object.entries(areas).map(([k, v]) => [k, v.color])), { VIDRIO: '#1F5FAE', ALUMINIO: '#475569', MOSTRADOR: '#A44A2A' });
});

test('tipografía compacta: título 22 negrita, cuerpo 14–15, etiquetas 12', () => {
  assert.equal(type.screenTitle.fontSize, 22);
  assert.equal(type.screenTitle.fontWeight, '700');
  for (const s of [type.body, type.bodySmall, type.bodyStrong]) assert.ok(s.fontSize >= 14 && s.fontSize <= 15);
  assert.equal(type.label.fontSize, 12);
  for (const s of Object.values(type)) assert.ok(s.fontSize >= 12, 'ningún texto bajo 12 px');
});

test('contraste ≥ 4,5:1 en todo par de texto, en claro y oscuro', () => {
  for (const scheme of SCHEMES) {
    const p = palettes[scheme];
    const pairs: [string, string, string][] = [
      ['texto/fondo', p.text, p.background], ['texto/superficie', p.text, p.surface],
      ['secundario/fondo', p.textMuted, p.background], ['secundario/superficie', p.textMuted, p.surface],
      ['principal/fondo', p.primaryText, p.background], ['principal/superficie', p.primaryText, p.surface],
      ['sobre principal', p.onPrimary, p.primary], ['principal/suave', p.primaryText, p.primarySoft],
    ];
    for (const tone of ['warning', 'danger', 'success', 'neutral', 'info'] as Tone[]) { const c = toneColors(scheme, tone); pairs.push([`chip ${tone}`, c.fg, c.bg]); }
    for (const area of Object.keys(areas) as AreaKey[]) { const c = areaChipColors(scheme, area); pairs.push([`área ${area}`, c.fg, c.bg]); }
    for (const kind of ['primary', 'secondary'] as const) { const c = buttonColors(scheme, kind); pairs.push([`botón ${kind}`, c.fg, c.bg]); }
    for (const selected of [true, false]) { const c = selectableColors(scheme, selected); pairs.push([`seleccionable ${selected}`, c.fg, c.bg]); }
    for (const [name, fg, bg] of pairs) assert.ok(contrastRatio(fg, bg) >= AA, `${scheme} ${name}: ${contrastRatio(fg, bg).toFixed(2)}`);
  }
});

test('en oscuro el principal se aclara a #5CC8C6 sólo en textos e íconos', () => {
  assert.equal(palettes.dark.primaryText, '#5CC8C6');
  assert.equal(palettes.dark.primary, '#0B6E70');
  assert.equal(buttonColors('dark', 'secondary').fg, '#5CC8C6');
});

test('botones compactos de 36–40 px con zona táctil de 44', () => {
  assert.ok(sizes.button >= 36 && sizes.button <= 40);
  assert.ok(sizes.buttonSmall >= 36 && sizes.buttonSmall <= 40);
  for (const h of [sizes.button, sizes.buttonSmall, sizes.segmented, sizes.chip]) assert.ok(h + 2 * touchSlop(h) >= 44, `alto ${h}`);
  assert.equal(touchSlop(56), 0);
  assert.ok(sizes.listRow >= 44 && sizes.tabBar >= 44 && sizes.fab >= 44 && sizes.header >= 44);
});

test('seleccionado se distingue por fondo, borde y peso, no sólo por color', () => {
  for (const scheme of SCHEMES) {
    const on = selectableColors(scheme, true), off = selectableColors(scheme, false);
    assert.notEqual(on.bg, off.bg);
    assert.notEqual(on.border, off.border);
    assert.notEqual(on.fontWeight, off.fontWeight);
  }
  assert.equal(buttonColors('light', 'primary', true).opacity, 0.5);
});

test('modo: sigue al sistema salvo elección manual; valor guardado inválido = sistema', () => {
  assert.equal(resolveScheme('system', 'dark'), 'dark');
  assert.equal(resolveScheme('system', 'light'), 'light');
  assert.equal(resolveScheme('system', null), 'light');
  assert.equal(resolveScheme('light', 'dark'), 'light');
  assert.equal(resolveScheme('dark', 'light'), 'dark');
  assert.equal(parsePreference('dark'), 'dark');
  assert.equal(parsePreference(null), 'system');
  assert.equal(parsePreference('azul'), 'system');
});

test('etiqueta accesible del control segmentado', () => {
  assert.equal(segmentLabel('Pendientes', 0, 3, 4), 'Pendientes, 4, 1 de 3');
  assert.equal(segmentLabel('Listas', 2, 3), 'Listas, 3 de 3');
  assert.equal(segmentLabel('En proceso', 1, 3, 0), 'En proceso, 0, 2 de 3');
});

const access = (permissions: string[], areaPerms: [string, string[]][] = []): Access =>
  ({ companyId: 'a', membershipId: 'm', permissions, areas: areaPerms.map(([systemKey, p], i) => ({ id: `ar${i}`, systemKey, permissions: p })) });

test('pestañas por rol', () => {
  const labels = (r: Parameters<typeof tabsForRole>[0]) => tabsForRole(r).map(t => t.label).join(' · ');
  assert.equal(labels('DUENO'), 'Inicio · Pedidos · Taller · Inventario · Más');
  assert.equal(labels('MOSTRADOR'), 'Inicio · Pedidos · Clientes · Más');
  assert.equal(labels('BODEGA'), 'Taller · Retales · Más');
});

test('el rol de la barra sale de los permisos verificados, no del nombre del rol', () => {
  assert.equal(roleKind(access(['members.read', 'orders.create', 'workorders.read'])), 'DUENO');
  assert.equal(roleKind(access(['orders.create', 'orders.read', 'inventory.read'])), 'MOSTRADOR');
  assert.equal(roleKind(access([], [['VIDRIO', ['workorders.read', 'workorders.update', 'offcuts.read']]])), 'BODEGA');
  // Permisos de área no ascienden a dueño ni a mostrador.
  assert.equal(roleKind(access([], [['ALUMINIO', ['members.read', 'orders.create']]])), 'BODEGA');
  assert.equal(tabsForAccess(access([])).at(-1)!.key, 'mas');
});

// Revisión estática de los componentes (no se pueden montar con node --test).
const glyphs = JSON.parse(readFileSync('node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/MaterialCommunityIcons.json', 'utf8'));
const componentsSource = readFileSync('src/ui/components.tsx', 'utf8');
const uiSources = ['components', 'shell', 'more-screens', 'preview-screen', 'states', 'sheet', 'variant-sheet', 'inventory-screen', 'taller-screen'].map(f => readFileSync(`src/ui/${f}.tsx`, 'utf8')).join('\n');

test('todos los íconos usados existen en MaterialCommunityIcons', () => {
  const names = new Set<string>([
    ...Object.values(areas).map(a => a.icon),
    ...[operationalChips, financialChips, stockChips].flatMap(m => Object.values(m).map(c => c.icon)),
    ...(['DUENO', 'MOSTRADOR', 'BODEGA'] as const).flatMap(r => tabsForRole(r).map(t => t.icon)),
    ...[...uiSources.matchAll(/(?:<Icon name|MaterialCommunityIcons name|icon)(?:=|: |\s*=\s*)['"]([a-z-]+)['"]/g)].map(m => m[1]!),
  ]);
  assert.ok(names.size >= 10);
  for (const n of names) assert.ok(n in glyphs, `ícono inexistente: ${n}`);
});

test('componentes y pantallas de src/ui sin hex sueltos ni emojis; rol accesible en todo lo pulsable', () => {
  assert.doesNotMatch(uiSources, /['"`]#[0-9A-Fa-f]{3,8}['"`]/);
  assert.doesNotMatch(uiSources, /\p{Extended_Pictographic}/u);
  const pressables = componentsSource.match(/<Pressable\b[^>]*/g) ?? [];
  assert.ok(pressables.length >= 7);
  for (const p of pressables) {
    assert.match(p, /accessibilityRole=/, p.slice(0, 80));
    assert.match(p, /accessibilityLabel=/, p.slice(0, 80));
  }
});

test('se exportan los componentes base pedidos', () => {
  for (const name of ['Card', 'ListCard', 'ListRow', 'StatusChip', 'AreaChip', 'SegmentedControl', 'FilterChip', 'PrimaryButton', 'SecondaryButton', 'Fab', 'CompactHeader', 'RoleTabBar'])
    assert.match(componentsSource, new RegExp(`export (function|const) ${name}\\b`), name);
});

test('estados: operativo y financiero con tonos distintos para el mismo código', () => {
  assert.equal(operationalChips.PENDIENTE.label, 'Pendiente');
  assert.equal(financialChips.PENDIENTE.label, 'Sin pagar');
  assert.notEqual(operationalChips.PENDIENTE.tone, financialChips.PENDIENTE.tone);
  assert.equal(operationalChips.LISTO.tone, 'success');
  assert.equal(stockChips.AGOTADO.tone, 'danger');
});

test('navegación: cada pestaña abre una pantalla; barra sólo en raíces de pestaña', () => {
  assert.deepEqual(TAB_ROUTES, { inicio: '/dashboard', pedidos: '/delivery', taller: '/taller', inventario: '/inventory', clientes: '/clientes', retales: '/retales', mas: '/mas' });
  for (const path of ['/dashboard', '/taller', '/inventory', '/inventory/', '/mas', '/delivery?x=1']) assert.ok(isTabRoot(path), path);
  for (const path of ['/', '/companies', '/login', '/new-order', '/inventory/abc', '/team', '/ajustes', '/dev-componentes', '/commands']) assert.ok(!isTabRoot(path), path);
});

test('pestaña activa según la ruta y el rol', () => {
  const dueno = tabsForRole('DUENO'), bodega = tabsForRole('BODEGA'), mostrador = tabsForRole('MOSTRADOR');
  assert.equal(tabForPath('/dashboard', dueno), 'inicio');
  assert.equal(tabForPath('/inventory', dueno), 'inventario');
  assert.equal(tabForPath('/retales', bodega), 'retales');
  assert.equal(tabForPath('/dashboard', bodega), undefined);
  assert.equal(tabForPath('/commands', mostrador), undefined);
  assert.equal(tabForPath('/taller', bodega), 'taller');
  assert.equal(tabForPath('/taller', dueno), 'taller');
  assert.equal(tabForPath('/new-order', dueno), undefined);
});

test('títulos del encabezado sin nombres técnicos de ruta', () => {
  assert.equal(routePath('inventory/index'), '/inventory');
  assert.equal(screenTitle('inventory/[productId]'), 'Producto');
  assert.equal(screenTitle('dev-componentes'), 'Componentes');
  for (const f of ['dashboard','delivery','commands','inventory/index','new-order','team','team/[membershipId]','areas','clientes','mas','ajustes','companies','login','register','create-company','join-company','stock-low','inventory/new'])
    assert.notEqual(screenTitle(f), 'VidriAlumControl', f);
});

test('la vista previa sólo existe en desarrollo y se llega desde Ajustes', () => {
  const preview = readFileSync('src/ui/preview-screen.tsx', 'utf8'), more = readFileSync('src/ui/more-screens.tsx', 'utf8');
  assert.match(preview, /if \(!__DEV__\) return <Redirect/);
  assert.match(more, /\{__DEV__ && [\s\S]*router\.push\('\/dev-componentes'\)/);
  for (const name of ['Card', 'ListCard', 'ListRow', 'StatusChip', 'AreaChip', 'SegmentedControl', 'FilterChip', 'PrimaryButton', 'SecondaryButton', 'Fab', 'CompactHeader', 'RoleTabBar'])
    assert.match(preview, new RegExp('<' + name + '\\b'), name);
});

test('el esqueleto quita la franja azul: sin color navy ni headerStyle en el layout', () => {
  const layout = readFileSync('app/_layout.tsx', 'utf8'), shell = readFileSync('src/ui/shell.tsx', 'utf8');
  assert.doesNotMatch(layout + shell, /navy|headerStyle|headerTintColor/);
  assert.match(shell, /header: /);
  assert.match(shell, /<RoleTabBar/);
});

// --- Modo oscuro: opción de Ajustes y modo del sistema (theme-store) ---
import { LEGACY_THEME_KEYS, THEME_KEY, createThemeStore, tabBarColors, themeFor, type ThemeStorage } from '../src/ui/theme-store.ts';
import { isRedesignedRoute } from '../src/ui/tabs.ts';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: ThemeStorage = {
    get: async key => data.get(key) ?? null,
    set: async (key, value) => { data.set(key, value); },
    remove: async key => { data.delete(key); },
  };
  return { storage, data };
}

test('al cambiar la opción en Ajustes cambian los colores que recibe la barra de pestañas', () => {
  const store = createThemeStore();
  const system = 'light';
  let renders = 0;
  store.subscribe(() => { renders++; });
  const bar = () => tabBarColors(themeFor(store.getPreference(), system).colors);

  const before = bar();
  assert.equal(before.background, palettes.light.surface);
  store.setPreference('dark');
  assert.equal(renders, 1, 'el proveedor recibe el aviso para volver a dibujar');
  const after = bar();
  assert.equal(after.background, palettes.dark.surface);
  assert.equal(after.active, palettes.dark.primaryText);
  assert.equal(after.inactive, palettes.dark.textMuted);
  assert.notDeepEqual(after, before);

  store.setPreference('light');
  assert.deepEqual(bar(), before);
  store.setPreference('light');
  assert.equal(renders, 2, 'elegir la misma opción no vuelve a dibujar');
});

test('por defecto sigue al sistema, también cuando el teléfono cambia de modo', () => {
  const store = createThemeStore();
  assert.equal(store.getPreference(), 'system');
  assert.equal(themeFor(store.getPreference(), 'dark').scheme, 'dark');
  assert.equal(themeFor(store.getPreference(), 'light').scheme, 'light');
  assert.equal(themeFor(store.getPreference(), null).scheme, 'light', 'sin dato del sistema, claro');
  assert.equal(tabBarColors(themeFor('system', 'dark').colors).background, palettes.dark.surface);
  assert.equal(themeFor('light', 'dark').scheme, 'light', 'la opción manual manda sobre el sistema');
});

test('una opción guardada vieja no bloquea: se borra y se sigue al sistema', async () => {
  const { storage, data } = memoryStorage({ [LEGACY_THEME_KEYS[0]!]: 'light' });
  const store = createThemeStore(storage);
  await store.hydrate();
  assert.equal(store.getPreference(), 'system');
  assert.equal(data.has(LEGACY_THEME_KEYS[0]!), false);

  const raro = createThemeStore(memoryStorage({ [THEME_KEY]: 'azul' }).storage);
  await raro.hydrate();
  assert.equal(raro.getPreference(), 'system', 'un valor desconocido no fija nada');
});

test('la opción se guarda con la clave nueva y se recupera al abrir la app', async () => {
  const { storage, data } = memoryStorage();
  createThemeStore(storage).setPreference('dark');
  await Promise.resolve();
  assert.equal(data.get(THEME_KEY), 'dark');
  const reopened = createThemeStore(storage);
  await reopened.hydrate();
  assert.equal(reopened.getPreference(), 'dark');
});

test('lo leído del teléfono no pisa una opción elegida mientras se leía', async () => {
  let release!: (v: string | null) => void;
  const storage: ThemeStorage = { get: () => new Promise(r => { release = r; }), set: async () => {}, remove: async () => {} };
  const store = createThemeStore(storage);
  const pending = store.hydrate();
  store.setPreference('dark');
  await new Promise(r => setTimeout(r, 0));
  release('light');
  await pending;
  assert.equal(store.getPreference(), 'dark');
});

test('sólo las pantallas nuevas cambian de fondo con el modo; las viejas siguen en claro', () => {
  for (const p of ['/mas', '/ajustes', '/clientes', '/dev-componentes', '/taller', '/inventory', '/inventory/index']) assert.ok(isRedesignedRoute(p), p);
  for (const p of ['/dashboard', '/delivery', '/commands', '/retales', '/inventory/new', '/new-order', '/team']) assert.ok(!isRedesignedRoute(p), p);
});

test('el proveedor de tema no fuerza el modo claro y la barra usa tabBarColors', () => {
  const ctx = readFileSync(new URL('../src/ui/theme-context.tsx', import.meta.url), 'utf8');
  assert.ok(!/DARK_MODE_READY/.test(ctx), 'sin interruptor que fuerce claro');
  assert.match(ctx, /useSyncExternalStore\(appThemeStore\.subscribe/);
  assert.match(ctx, /useColorScheme\(\)/);
  const comps = readFileSync(new URL('../src/ui/components.tsx', import.meta.url), 'utf8');
  const bar = comps.slice(comps.indexOf('export function RoleTabBar'));
  assert.match(bar, /tabBarColors\(colors\)/);
  const layout = readFileSync(new URL('../app/_layout.tsx', import.meta.url), 'utf8');
  assert.match(layout, /<ThemeProvider>[\s\S]*<AppShell \/>[\s\S]*<\/ThemeProvider>/, 'proveedor en la raíz, envolviendo el shell');
  const app = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
  assert.equal(app.userInterfaceStyle, 'automatic');
});
