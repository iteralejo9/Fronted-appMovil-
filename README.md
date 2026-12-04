# VidriAlumControl móvil

Aplicación Expo SDK 58, TypeScript y Expo Router para Android e iOS. Incluye registro, acceso y empresas según los endpoints existentes del backend. El panel comercial es un marcador; no implementa catálogo, permisos, pedidos ni pagos. La empresa seleccionada es contexto visual, no autorización: el servidor comprueba la membresía. No se muestra un rol porque la API no lo proporciona.

## Inicio

1. Instala Node.js compatible con Expo SDK 58 y ejecuta `npm ci`.
2. Configura `EXPO_PUBLIC_API_URL` con el origen HTTPS de la API (sin credenciales ni `/` final). Esta variable se incorpora al paquete y **es pública**. No introduzcas secretos. Ejemplo PowerShell: `$env:EXPO_PUBLIC_API_URL="https://api.ejemplo.com"`.
3. Ejecuta `npx expo start`; abre con una versión compatible de Expo Go o usa un cliente de desarrollo. `npm run android` abre Android y `npm run ios` requiere el entorno de Apple.
4. Para comprobar: `npm test`, `npm run typecheck`, `npx expo install --check` y `npx expo export --platform android --platform ios`.

El backend debe estar en ejecución y ser accesible desde el dispositivo, con base de datos y variables propias configuradas por separado. Las rutas usadas son `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` y `/companies`; no se cambia el backend.

## Red local y seguridad

Usa HTTPS con certificado válido y confiable para la plataforma siempre que sea posible. En modo de desarrollo, el cliente permite HTTP únicamente para localhost, 127.0.0.1 y direcciones IPv4 privadas; por ejemplo `http://10.0.2.2:PUERTO` apunta desde el emulador Android al anfitrión. En un teléfono físico, localhost es el propio teléfono: usa la IP privada del equipo, la misma red, un backend escuchando en la interfaz apropiada y reglas de firewall seguras. HTTP transmite credenciales en texto claro: solo para pruebas locales aisladas, nunca para datos reales ni producción.

Permitir la URL en JavaScript **no garantiza que el sistema operativo permita HTTP**. Android API 28+ puede bloquear tráfico en claro y ATS de iOS puede bloquearlo; Expo Go tiene sus propias políticas y no permite modificar su configuración nativa. Si falla, usa HTTPS confiable accesible al dispositivo o un cliente de desarrollo específico para pruebas con configuración nativa revisada. Este proyecto no relaja Android ni ATS para producción. En un dispositivo HTTPS requiere una cadena de certificados confiable; un certificado autofirmado sin confianza instalada no basta.

## Sesión y límites

Access token solo en memoria; refresh token en SecureStore, con rotación serializada. Antes de enviar un refresh se invalida el valor anterior localmente: una respuesta perdida requiere volver a entrar, nunca reutilizarlo. Logout descarta la sesión en memoria, espera un refresh en curso y trata de revocar el token vigente. La respuesta del servidor no garantiza por sí sola la revocación; si falla el almacenamiento seguro tampoco se puede garantizar el borrado persistente y se informa expresamente. En ese caso es necesario revisar o restablecer el almacenamiento de la aplicación; aún no existe una función administrativa de revocación. Nunca se reintenta una mutación tras una interrupción ambigua; tras un error de creación, revisar la lista antes de volver a intentar.

Si la respuesta de rotación se pierde después de que el servidor consumió el token, el cliente no conoce el sucesor y no puede revocarlo: la sesión remota puede permanecer activa hasta su expiración o revocación por un mecanismo externo.

Las pruebas de sesión usan dobles de red y almacenamiento; no sustituyen pruebas en Android/iOS, accesibilidad con lectores de pantalla, integración con backend real ni aislamiento A/B del servidor. `expo export` genera bundles JavaScript: no es un build nativo ni una publicación. Las funciones de recuperación, invitaciones y módulos comerciales no están implementadas.

## Diagnóstico de la demo Android

- Para la demo recomendada usa la conexión USB descrita abajo. El servidor `demo-local.cjs` solo escucha en loopback: no es accesible directamente mediante la IPv4 de la red local. Nunca publiques credenciales en `EXPO_PUBLIC_API_URL`.
- Comprueba por separado que el backend y su base de desarrollo están disponibles. No expongas el servicio a Internet. La URL HTTP solo se acepta en desarrollo y la plataforma o Expo Go pueden bloquearla; consulta las limitaciones de red anteriores.
- Las solicitudes de red tienen un límite de 15 segundos, incluso si el transporte no responde. Un timeout no prueba que una operación falló en el servidor: revisa la lista antes de repetir una creación. Si falla o vence un refresh, el token anterior no se reutiliza y hay que iniciar sesión de nuevo; la revocación remota puede ser incierta. Si el almacenamiento seguro no responde, la app informa el fallo y bloquea nuevas operaciones de almacenamiento hasta reiniciarse, sin asumir que la limpieza persistente haya ocurrido.

### Demo Android por USB (sin túneles externos)

1. Instala Android SDK Platform-Tools y asegúrate de que `adb` esté disponible. En el teléfono activa las opciones de desarrollador y la depuración USB; conecta por USB y acepta la autorización RSA. Comprueba que `adb devices` muestra el dispositivo como `device`.
2. En `Backend-appMovil-`, ejecuta `node scripts/demo-local.cjs` con `vidrialum_dev` configurada. Es la base de desarrollo, no `vidrialum_test`. El script escucha exclusivamente en `127.0.0.1:3000`; usa únicamente cuentas y datos ficticios. Si el puerto ya está ocupado, detén la instancia anterior antes de iniciarlo.
3. Ejecuta `adb reverse tcp:3000 tcp:3000`. En PowerShell, antes de iniciar Expo, configura `$env:EXPO_PUBLIC_API_URL="http://127.0.0.1:3000"` y ejecuta `npx expo start --localhost`. Si Metro debe llegar al teléfono por USB, ejecuta también `adb reverse tcp:8081 tcp:8081`. Abre el proyecto con Expo Go compatible o un cliente de desarrollo.
4. Si se desconecta el USB, verifica `adb devices` y vuelve a configurar los reverse. Detén Expo y el backend al terminar; elimina los redireccionamientos con `adb reverse --remove tcp:3000` y, si se usó, `adb reverse --remove tcp:8081`.

HTTP solo se permite en desarrollo y transmite credenciales sin cifrar; no uses cuentas reales. Expo Go o las políticas de Android pueden impedir tráfico HTTP en claro incluso con `adb reverse`; se necesita comprobarlo en el dispositivo real. No se ha verificado este flujo en un teléfono ni se garantiza que funcione. No usar túneles externos ni exponer el backend a Internet.
