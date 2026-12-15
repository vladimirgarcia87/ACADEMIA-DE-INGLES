# LinguaBridge Academy

**Sistema de gestión para una academia de inglés** construido con el mismo stack que Restaurant Pro: HTML, CSS y JavaScript puro (módulos ES, sin build), PWA propia y Supabase como backend (PostgreSQL, Auth, Realtime, Storage y Edge Functions en Deno/TypeScript), con Stripe preparado para pagos y despliegue estático en Vercel.

> Sitio público + portal privado para alumnos, profesores y administración. De A1 a C2.

## Despliegue actual

| Servicio | Ubicación |
|---|---|
| Web (Vercel) | https://academia-de-ingles-flax.vercel.app |
| Supabase | Proyecto `ACADEMIA-DE-INGLES` · `tkxjufwcuahxqvcwxiah` · us-east-1 |
| GitHub | https://github.com/vladimirgarcia87/ACADEMIA-DE-INGLES |
| Administrador | `vladimir.garcia87@gmail.com` (perfil con rol `admin`) |

> Las Edge Functions y Stripe quedan pendientes de configurar con las claves del proyecto (ver secciones 4.3 y 4.4).

---

## 1. Qué incluye

### Sitio público (`index.html`)
- Landing editorial con hero, catálogo de cursos, metodología, testimonios, FAQ y contacto.
- Catálogo leído desde Supabase (con contenido de respaldo si aún no hay configuración).
- **Test de nivel gratuito** de 18 preguntas (A1–C2) que se califica en el servidor mediante RPC `security definer` (las respuestas correctas nunca llegan al navegador).
- Verificación pública de certificados por código.
- Instalación como PWA.

### Portal del alumno
- Panel con próxima clase, asistencia, saldo, progreso y avisos.
- Mis cursos: módulos, lecciones y progreso marcable.
- Horario, tareas con entrega y retroalimentación, asistencia, facturas y pago con Stripe.
- Certificados imprimibles y verificables, chat de grupo, perfil y notificaciones push.

### Portal del profesor
- Panel con grupos, clases del día y entregas por calificar.
- Mis grupos, roster de estudiantes, asistencia por sesión, creación de tareas y calificación.
- Chat con sus grupos.

### Portal de administración
- Panel con métricas del negocio e ingresos por mes.
- CRUD de estudiantes y profesores (creación de cuentas con Edge Function).
- CRUD de cursos con gestor de módulos/lecciones, grupos, sesiones e inscripciones.
- Facturación, pagos, conciliación Stripe, test de nivel (prospectos), certificados, planes y ajustes.

### Transversal
- Roles reales (`admin`, `teacher`, `student`) protegidos por RLS.
- Notificaciones en tiempo real, chat en tiempo real, asistencia en vivo.
- PWA instalable con service worker versionado.
- Modo oscuro no incluido (diseño claro editorial); tema centralizado en tokens CSS.

---

## 2. Stack

| Capa | Tecnología |
|---|---|
| Frontend | HTML, CSS, JavaScript ES Modules. Sin framework ni build. |
| PWA | `manifest.webmanifest` + `sw.js` propio (caché versionada). |
| Librerías | Supabase JS y fuentes de Google (CDN). Gráficos y UI propios. |
| Backend | Supabase: PostgreSQL, Auth, Realtime, Storage. |
| Funciones | Edge Functions en Deno/TypeScript (`create-user`, `stripe-checkout`, `stripe-webhook`, `send-push`). |
| Pagos | Stripe Checkout + webhook firmado. |
| Hosting | Vercel (sitio estático). |
| Control de versiones | Git/GitHub. |

---

## 3. Estructura del proyecto

```
linguabridge-academy/
├── index.html                 # Sitio público
├── app.html                   # Portal (SPA con hash routing)
├── manifest.webmanifest
├── sw.js                      # Service worker
├── favicon.svg
├── vercel.json                # Headers + CSP
├── .vercelignore
├── css/
│   ├── base.css               # Tokens y componentes compartidos
│   ├── landing.css
│   └── app.css
├── js/
│   ├── config.js              # ⚠️ URL + anon key de Supabase
│   ├── landing.js
│   ├── placement.js           # Test de nivel
│   ├── pwa.js
│   ├── lib/                   # supabase, format, ui, charts, crud, push
│   └── app/
│       ├── main.js            # Bootstrap, auth, sesión
│       ├── auth.js            # Login, registro, recuperación
│       ├── shell.js           # Sidebar/topbar por rol
│       ├── router.js          # Rutas por rol
│       ├── notifications.js
│       └── views/             # 20 vistas (alumno, profesor, admin)
├── icons/                     # PNG de la PWA + script generador
└── supabase/
    ├── migrations/
    │   ├── 001_schema.sql      # 23 tablas, índices, secuencia
    │   ├── 002_functions.sql   # Helpers, triggers, RPCs
    │   ├── 003_rls.sql         # RLS, Storage y Realtime
    │   └── 004_seed.sql        # Cursos, lecciones, planes, test
    ├── functions/             # 4 Edge Functions + _shared
    └── .env.example           # Secrets (no subir .env)
```

---

## 4. Puesta en marcha

### 4.1 Supabase
1. Crea un proyecto en [supabase.com](https://supabase.com) (nombre sugerido: **academia de ingles**).
2. En **SQL Editor**, ejecuta en orden:
   `001_schema.sql` → `002_functions.sql` → `003_rls.sql` → `004_seed.sql`.
   Las migraciones son defensivas y pueden reaplicarse.
3. En **Authentication → URL Configuration**:
   - Site URL: `https://tu-app.vercel.app`
   - Redirect URLs: `https://tu-app.vercel.app/**` y `http://localhost:3000/**`
4. Copia **Project URL** y **anon public key** en `js/config.js`.

> La `anon key` es pública por diseño. **Nunca** pongas la `service_role` en el frontend.

### 4.2 Tu primer administrador
1. Abre el portal y regístrate (`app.html#/registro`).
2. En SQL Editor:
   ```sql
   update public.profiles
   set role = 'admin'
   where email = 'tu-correo@ejemplo.com';
   ```
3. Vuelve a entrar. Ya verás la navegación de administración.

### 4.3 Edge Functions
Con la CLI de Supabase:
```bash
supabase login
supabase link --project-ref TU_PROJECT_REF
supabase functions deploy create-user
supabase functions deploy stripe-checkout
supabase functions deploy send-push
supabase functions deploy stripe-webhook --no-verify-jwt
```
Configura los secrets (copia `supabase/.env.example` a `supabase/.env`):
```bash
supabase secrets set --env-file ./supabase/.env
```
`stripe-webhook` va sin JWT de Supabase porque la autenticación la hace la firma de Stripe (se verifica con HMAC SHA-256 y tolerancia de 5 minutos).

### 4.4 Stripe
1. Crea tu cuenta y obtén `STRIPE_SECRET_KEY` (modo test primero).
2. Añade el endpoint del webhook:
   `https://TU_PROJECT_REF.supabase.co/functions/v1/stripe-webhook`
   Evento: `checkout.session.completed`.
3. Copia el `whsec_...` a `STRIPE_WEBHOOK_SECRET` y vuelve a desplegar secrets.
4. Prueba con la tarjeta `4242 4242 4242 4242`, cualquier fecha futura y CVC.

### 4.5 Vercel
- Importa el repositorio en Vercel. Framework: **Other**. Sin build command. Output: raíz del proyecto.
- `vercel.json` ya define CSP, headers de seguridad y caché del service worker.
- O por CLI: `vercel --prod`.

---

## 5. Modelo de datos (23 tablas)

| Área | Tablas |
|---|---|
| Personas | `profiles` |
| Catálogo | `courses`, `modules`, `lessons`, `materials` |
| Clases | `groups`, `group_sessions`, `enrollments`, `attendance` |
| Evaluación | `assignments`, `submissions`, `placement_questions`, `placement_attempts` |
| Dinero | `plans`, `invoices`, `payments` |
| Logros | `certificates`, `lesson_progress` |
| Comunicación | `messages`, `notifications`, `push_subscriptions` |
| Extras | `reviews`, `settings` |

Storage: buckets `avatars` (público), `materials` (privado, por curso) y `certificates` (privado, por alumno).

---

## 6. Seguridad

- **RLS activo en las 23 tablas.** El cliente solo ve lo que le corresponde.
- Helpers `security definer` con `search_path` fijado para evitar recursión y secuestro de esquema.
- El trigger de alta fuerza siempre `role = 'student'`: nadie puede autoasignarse admin desde el registro.
- Un trigger protege `role`, `level`, `is_active` y `email` frente a cambios de no administradores.
- Las Edge Functions validan el JWT y el rol antes de usar `service_role`.
- El test de nivel se califica en el servidor; el navegador solo recibe preguntas sin respuestas.
- El webhook de Stripe verifica firma, timestamp e idempotencia (`stripe_event_id`).
- CSP estricta, `X-Content-Type-Options`, `Referrer-Policy` y `Permissions-Policy` en Vercel.
- Los secretos viven en Supabase Secrets, nunca en el repositorio.

---

## 7. Flujo de negocio

1. El prospecto hace el **test de nivel** y queda registrado como lead con nivel recomendado.
2. Se registra en el portal y solicita inscripción a un grupo abierto.
3. El administrador **aprueba** la inscripción y genera una **factura**.
4. El alumno paga con Stripe o el administrador registra el pago.
5. El profesor toma asistencia, crea tareas y califica.
6. Al completar el curso, el administrador emite el **certificado**; el alumno lo imprime y cualquiera lo verifica por código.

---

## 8. PWA y notificaciones

- El service worker precarga el shell y usa `network-first` para navegación y `stale-while-revalidate` para estáticos. Nunca cachea respuestas de Supabase.
- Para regenerar los iconos: `powershell -File icons/generate-icons.ps1`.
- Push (opcional): genera claves con `npx web-push generate-vapid-keys`, pega la pública en `js/config.js` (`VAPID_PUBLIC_KEY`), guarda ambas en Supabase Secrets y despliega `send-push`.

---

## 9. Personalización

- **Marca y colores:** `css/base.css` (bloque `:root`) y `js/config.js`.
- **Textos de la landing:** `index.html`.
- **Cursos y contenido:** desde el panel admin o `004_seed.sql`.
- **Niveles:** `LEVELS` y `LEVEL_INFO` en `js/config.js` (y los `check` de la base si añades más).
- **Moneda:** `settings.currency` + `js/config.js`.

---

## 10. Checklist de pruebas

- [ ] Registro → perfil creado como `student`.
- [ ] Admin creado por SQL → ve el panel de administración.
- [ ] Crear profesor/alumno desde admin (Edge Function `create-user`).
- [ ] Crear grupo, sesión e inscribir alumno.
- [ ] Aprobar inscripción → factura → pago de prueba Stripe → webhook marca pagada.
- [ ] Profesor toma asistencia y califica una tarea.
- [ ] Alumno ve su progreso, asistencia y certificado.
- [ ] Test de nivel desde la landing → intento visible en admin.
- [ ] Verificar certificado por código en la landing.
- [ ] Instalar la PWA y comprobar el modo offline básico.

---

## 11. Notas

- No hay build ni dependencias npm para la app: se sirve tal cual.
- El proyecto está preparado para usar Supabase, Stripe y Vercel, pero necesita las claves reales de cada cuenta para funcionar en producción.
- Los nombres de proyecto sugeridos: Supabase `academia de ingles`, repositorio `ACADEMIA DE INGLÉS`, carpeta local `ACADEMIA DE INGLÉS`.

Hecho con cuidado para quienes quieren aprender inglés y para quienes lo enseñan.
