// @ts-nocheck
/**
 * Genera el código de recuperación de contraseña de una cuenta, sin enviar correo, para
 * pasárselo al usuario a mano (por WhatsApp) mientras el proyecto no tenga SMTP propio.
 *
 *   npm run recovery-code -- correo@ejemplo.com           # host (proyecto enlazado)
 *   npm run recovery-code -- correo@ejemplo.com --local   # Supabase local
 *
 * El usuario lo canjea en la app: "¿Olvidaste tu contraseña?" → su correo → "Ya tengo un código".
 * Vale una hora y un solo uso; generar otro invalida el anterior.
 *
 * La clave service-role se pide a la CLI de Supabase en cada ejecución (sesión de `supabase login`)
 * y solo vive en memoria: no se guarda en disco ni se imprime. Nunca va en la app.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BACKEND = join(ROOT, 'backend');

const args = process.argv.slice(2);
const local = args.includes('--local');
const email = args.find((a) => !a.startsWith('--'))?.trim().toLowerCase();

function exitWith(message) {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
}

if (!email || !email.includes('@')) {
  exitWith('Uso: npm run recovery-code -- correo@ejemplo.com [--local]');
}

function supabaseCli(cliArgs) {
  // `npx` en Windows es un .cmd: necesita shell. Los argumentos son fijos, salvo el ref del proyecto.
  return execFileSync('npx', ['supabase', ...cliArgs], {
    cwd: BACKEND,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
  });
}

function resolveTarget() {
  if (local) {
    const status = JSON.parse(supabaseCli(['status', '-o', 'json']));
    if (!status.API_URL || !status.SERVICE_ROLE_KEY) exitWith('Supabase local no está corriendo.');
    return { url: status.API_URL, key: status.SERVICE_ROLE_KEY, label: 'Supabase local' };
  }
  let ref;
  try {
    ref = readFileSync(join(BACKEND, 'supabase', '.temp', 'project-ref'), 'utf8').trim();
  } catch {
    exitWith('No hay proyecto enlazado. Corre `npx supabase link` en backend/.');
  }
  if (!/^[a-z0-9]{20}$/.test(ref)) exitWith(`Ref de proyecto inesperado: ${ref}`);
  let keys;
  try {
    keys = JSON.parse(supabaseCli(['projects', 'api-keys', '--project-ref', ref, '-o', 'json']));
  } catch {
    exitWith('La CLI no pudo leer las claves. ¿Hiciste `npx supabase login`?');
  }
  const key =
    keys.find((k) => k.name === 'service_role')?.api_key ??
    keys.find((k) => k.type === 'secret')?.api_key;
  if (!key) exitWith('No se encontró la clave service-role del proyecto.');
  return { url: `https://${ref}.supabase.co`, key, label: `host ${ref}` };
}

const target = resolveTarget();

const response = await fetch(`${target.url}/auth/v1/admin/generate_link`, {
  method: 'POST',
  headers: {
    apikey: target.key,
    Authorization: `Bearer ${target.key}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ type: 'recovery', email }),
});
const body = await response.json().catch(() => ({}));

if (!response.ok) {
  const detail = body.msg ?? body.message ?? body.error_description ?? response.statusText;
  if (response.status === 404 || /not found/i.test(String(detail))) {
    exitWith(`No existe una cuenta con el correo ${email} (${target.label}).`);
  }
  exitWith(`Supabase respondió ${response.status}: ${detail}`);
}

const code = body.email_otp ?? body.properties?.email_otp;
if (!code) exitWith('La respuesta no trajo el código.');

console.log(`
Código de recuperación para ${email} (${target.label}):

    ${code}

Vale 1 hora y un solo uso. Mensaje para enviar:

  Tu código para recuperar la contraseña de Turnos Salón es ${code}. En la app toca
  "¿Olvidaste tu contraseña?", escribe tu correo, toca "Ya tengo un código" y crea tu
  contraseña nueva. Vence en una hora.
`);
