# VidriAlumControl móvil

Aplicación Expo SDK 58, TypeScript y Expo Router para Android e iOS. Incluye registro, acceso y empresas según los endpoints existentes del backend, además de consultas de áreas, equipo y catálogo sujetas a permisos. El catálogo es de solo lectura; pedidos y pagos no están implementados. La empresa seleccionada es contexto visual, no autorización: el servidor comprueba la membresía. La lista de equipo no muestra roles porque la API no los proporciona; solo identifica al propietario cuando es el usuario actual y el contexto lo confirma.

## Inicio

1. Instala Node.js compatible con Expo SDK 58 y ejecuta `npm ci`.
2. Configura `EXPO_PUBLIC_API_URL` con el origen HTTPS de la API (sin credenciales ni `/` final). Esta variable se incorpora al paquete y **es pública**. No introduzcas secretos. Ejemplo PowerShell: `$env:EXPO_PUBLIC_API_URL="https://api.ejemplo.com"`.
3. Ejecuta `npx expo start`; abre con una versión compatible de Expo Go o usa un cliente de desarrollo. `npm run android` abre Android y `npm run ios` requiere el entorno de Apple.
4. Para comprobar: `npm test`, `npm run typecheck`, `npx expo install --check` y `npx expo export --platform android --platform ios`.

El backend debe estar en ejecución y ser accesible desde el dispositivo, con base de datos y variables propias configuradas por separado. Las rutas usadas incluyen `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/companies` y, con el módulo de acceso habilitado, los endpoints de contexto, áreas y miembros por empresa, incluido `GET /companies/:companyId/members/:membershipId` para el detalle. La ruta debe existir en la versión de backend desplegada.

El detalle muestra las áreas y roles asignados que devuelve el servidor. La selección múltiple es solo una vista previa deshabilitada: necesita `areas.read` para consultar el catálogo y no guarda cambios. Activar la administración requiere definir y probar un contrato para actualizar varias áreas, permisos, manejo de concurrencia, auditoría y aislamiento entre empresas; la ruta actual sustituye roles de una sola área y no equivale a ese contrato.

Inventario consulta primero el contexto de acceso y solo solicita lista o detalle cuando incluye `inventory.read`; el servidor vuelve a autorizar. Los filtros son locales. El formulario de producto es una vista previa sin llamada POST, con guardado siempre deshabilitado. No hay stock, bodegas ni movimientos. Hasta que la migración y permisos sean habilitados mediante el proceso autorizado, se espera falta de permiso o indisponibilidad, no una lista de demostración. Un 404 puede significar empresa, producto o módulo inexistente y se muestra sin atribuir una causa concreta; un 500 es un error general, no se asume que sea falta de migración.

### Recorrido de demostración por Wi-Fi

IP Wi-Fi detectada al preparar esta guía: **192.168.194.43**. Puede cambiar; confírmala con `ipconfig` el día de la presentación. El teléfono y el PC deben estar en la misma red privada, sin aislamiento entre clientes. Usa una cuenta y empresa de prueba autorizadas, no datos reales, y mantén deshabilitado el bootstrap administrativo. No crear empresas ni modificar asignaciones durante la demo.

1. En una terminal PowerShell, desde `Backend-appMovil-`, con su configuración de base y secretos ya establecida privadamente y la migración de acceso anterior instalada, ejecutar `$env:ENABLE_ACCESS_MODULE='true'` y después `npm run dev`. El servidor usa el puerto configurado en `PORT` (3000 por defecto) y escucha en todas las interfaces: limita el acceso mediante firewall a la red y dispositivos autorizados; no lo expongas a Internet. No imprimir ni compartir sus variables sensibles. Habilitar el módulo también activa la provisión de acceso al crear empresas; no usar esa operación en la presentación.
2. En otra terminal, desde `Fronted-appMovil-`, ejecutar `$env:EXPO_PUBLIC_API_URL='http://192.168.194.43:3000'` y `npx expo start --lan`; ajusta IP y puerto si han cambiado. La URL es pública y nunca debe contener credenciales. Abrir el QR con Expo Go compatible. HTTP local solo para una red aislada y datos de prueba: transmite credenciales sin cifrar; preferir HTTPS confiable.
3. Iniciar sesión, elegir la empresa autorizada y mostrar **Áreas → Inicio → Equipo → detalle de un miembro**. En el detalle, mostrar roles y áreas devueltos por el servidor y explicar que la selección de áreas es solo una vista previa sin guardado.
4. En **Inicio → Inventario**, con una cuenta sin `inventory.read` debe mostrarse falta de permiso y no consultarse productos. También puede aparecer indisponibilidad si el módulo o el contexto no están habilitados. El formulario es una vista previa que no guarda; no presentar existencias ni movimientos como implementados. Volver a Inicio y cerrar sesión.

El backend actualizado incluye `GET /companies/:companyId/members/:membershipId` solo con `ENABLE_ACCESS_MODULE=true`. `scripts/demo-local.cjs` escucha únicamente en loopback **y no monta el módulo de acceso**, aunque se defina esa variable; por tanto no sirve para demostrar Áreas, Equipo ni detalle. Si el backend ya está en ejecución, verificar su versión y configuración en vez de iniciar otra instancia en el mismo puerto. El flujo Wi-Fi, firewall, Expo Go y teléfono deben comprobarse manualmente; no se han validado físicamente en esta revisión.

## Red local y seguridad

Usa HTTPS con certificado válido y confiable para la plataforma siempre que sea posible. En modo de desarrollo, el cliente permite HTTP únicamente para localhost, 127.0.0.1 y direcciones IPv4 privadas; por ejemplo `http://10.0.2.2:PUERTO` apunta desde el emulador Android al anfitrión. En un teléfono físico, localhost es el propio teléfono: usa la IP privada del equipo, la misma red, un backend escuchando en la interfaz apropiada y reglas de firewall seguras. HTTP transmite credenciales en texto claro: solo para pruebas locales aisladas, nunca para datos reales ni producción.

Permitir la URL en JavaScript **no garantiza que el sistema operativo permita HTTP**. Android API 28+ puede bloquear tráfico en claro y ATS de iOS puede bloquearlo; Expo Go tiene sus propias políticas y no permite modificar su configuración nativa. Si falla, usa HTTPS confiable accesible al dispositivo o un cliente de desarrollo específico para pruebas con configuración nativa revisada. Este proyecto no relaja Android ni ATS para producción. En un dispositivo HTTPS requiere una cadena de certificados confiable; un certificado autofirmado sin confianza instalada no basta.

## Sesión y límites

Access token solo en memoria; refresh token en SecureStore, con rotación serializada. Antes de enviar un refresh se invalida el valor anterior localmente: una respuesta perdida requiere volver a entrar, nunca reutilizarlo. Logout descarta la sesión en memoria, espera un refresh en curso y trata de revocar el token vigente. La respuesta del servidor no garantiza por sí sola la revocación; si falla el almacenamiento seguro tampoco se puede garantizar el borrado persistente y se informa expresamente. En ese caso es necesario revisar o restablecer el almacenamiento de la aplicación; aún no existe una función administrativa de revocación. Nunca se reintenta una mutación tras una interrupción ambigua; tras un error de creación, revisar la lista antes de volver a intentar.

Si la respuesta de rotación se pierde después de que el servidor consumió el token, el cliente no conoce el sucesor y no puede revocarlo: la sesión remota puede permanecer activa hasta su expiración o revocación por un mecanismo externo.

Las pruebas de sesión usan dobles de red y almacenamiento; no sustituyen pruebas en Android/iOS, accesibilidad con lectores de pantalla, integración con backend real ni aislamiento A/B del servidor. `expo export` genera bundles JavaScript: no es un build nativo ni una publicación. Las funciones de recuperación, invitaciones y módulos comerciales no están implementadas.

## Diagnóstico de la demo Android

- Para demostrar Áreas y Equipo usa el servidor actualizado con el módulo de acceso habilitado según el recorrido Wi-Fi anterior. El servidor `demo-local.cjs` solo escucha en loopback y no monta ese módulo. Nunca publiques credenciales en `EXPO_PUBLIC_API_URL`.
- Comprueba por separado que el backend y su base de desarrollo están disponibles. No expongas el servicio a Internet. La URL HTTP solo se acepta en desarrollo y la plataforma o Expo Go pueden bloquearla; consulta las limitaciones de red anteriores.
- Las solicitudes de red tienen un límite de 15 segundos, incluso si el transporte no responde. Un timeout no prueba que una operación falló en el servidor: revisa la lista antes de repetir una creación. Si falla o vence un refresh, el token anterior no se reutiliza y hay que iniciar sesión de nuevo; la revocación remota puede ser incierta. Si el almacenamiento seguro no responde, la app informa el fallo y bloquea nuevas operaciones de almacenamiento hasta reiniciarse, sin asumir que la limpieza persistente haya ocurrido.

### Conexión USB histórica (solo login y empresas; sin módulo de acceso)

1. Instala Android SDK Platform-Tools y asegúrate de que `adb` esté disponible. En el teléfono activa las opciones de desarrollador y la depuración USB; conecta por USB y acepta la autorización RSA. Comprueba que `adb devices` muestra el dispositivo como `device`.
2. En `Backend-appMovil-`, ejecuta `node scripts/demo-local.cjs` con `vidrialum_dev` configurada. Es la base de desarrollo, no `vidrialum_test`. El script escucha exclusivamente en `127.0.0.1:3000`; usa únicamente cuentas y datos ficticios. Si el puerto ya está ocupado, detén la instancia anterior antes de iniciarlo.
3. Ejecuta `adb reverse tcp:3000 tcp:3000`. En PowerShell, antes de iniciar Expo, configura `$env:EXPO_PUBLIC_API_URL="http://127.0.0.1:3000"` y ejecuta `npx expo start --localhost`. Si Metro debe llegar al teléfono por USB, ejecuta también `adb reverse tcp:8081 tcp:8081`. Abre el proyecto con Expo Go compatible o un cliente de desarrollo.
4. Si se desconecta el USB, verifica `adb devices` y vuelve a configurar los reverse. Detén Expo y el backend al terminar; elimina los redireccionamientos con `adb reverse --remove tcp:3000` y, si se usó, `adb reverse --remove tcp:8081`.

HTTP solo se permite en desarrollo y transmite credenciales sin cifrar; no uses cuentas reales. Expo Go o las políticas de Android pueden impedir tráfico HTTP en claro incluso con `adb reverse`; se necesita comprobarlo en el dispositivo real. No se ha verificado este flujo en un teléfono ni se garantiza que funcione. No usar túneles externos ni exponer el backend a Internet.
