import { Stack } from 'expo-router';

/**
 * Altas que también se abren desde un selector del turno (PickerScreen manda `fromPicker`). Ahí
 * entran con el mismo fundido que el selector: la animación lateral por defecto movía por separado
 * el selector y el turno que está debajo, y se veía un salto. Desde los listados no cambia.
 */
function createScreenOptions({ route }: { route: { params?: object } }) {
  const fromPicker = route.params !== undefined && 'fromPicker' in route.params;
  return fromPicker ? ({ animation: 'fade' } as const) : {};
}

/**
 * Layout del grupo (app) — registra las 22 rutas internas (§7).
 * Los 9 modales usan presentation: 'modal' (overlay sobre la pantalla padre).
 * El header propio de la app lo dibuja AppScreen; aquí ocultamos el nativo.
 */
export default function AppLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* Principales */}
      <Stack.Screen name="owner" />
      <Stack.Screen name="agenda" />
      <Stack.Screen name="commissions" />
      <Stack.Screen name="day-closing" />
      <Stack.Screen name="my-days" />
      <Stack.Screen name="stats" />
      <Stack.Screen name="settings" />
      <Stack.Screen name="sign-out" options={{ presentation: 'transparentModal', animation: 'fade' }} />

      {/* Servicios */}
      <Stack.Screen name="services/index" />
      <Stack.Screen name="services/new" options={createScreenOptions} />
      <Stack.Screen name="services/[id]/edit" />
      <Stack.Screen name="services/[id]/delete" options={{ presentation: 'transparentModal', animation: 'fade' }} />

      {/* Trabajadores */}
      <Stack.Screen name="workers/index" />
      <Stack.Screen name="workers/new" options={createScreenOptions} />
      <Stack.Screen name="workers/[id]/edit" />
      <Stack.Screen name="workers/[id]/commission" />
      <Stack.Screen name="workers/[id]/delete" options={{ presentation: 'transparentModal', animation: 'fade' }} />
      <Stack.Screen name="workers/[id]/unlink" options={{ presentation: 'transparentModal', animation: 'fade' }} />
      <Stack.Screen name="workers/[id]/invite" options={{ presentation: 'modal' }} />

      {/* Clientes */}
      <Stack.Screen name="clients/index" />
      <Stack.Screen name="clients/new" options={createScreenOptions} />
      <Stack.Screen name="clients/[id]/edit" />
      <Stack.Screen name="clients/[id]/delete" options={{ presentation: 'transparentModal', animation: 'fade' }} />

      {/* Turnos */}
      <Stack.Screen name="appointments/[id]/index" />
      <Stack.Screen name="appointments/new" />
      <Stack.Screen name="appointments/[id]/edit" />
      <Stack.Screen name="appointments/[id]/delete" options={{ presentation: 'transparentModal', animation: 'fade' }} />
      <Stack.Screen name="appointments/[id]/payment" options={{ presentation: 'modal' }} />
      <Stack.Screen name="appointments/pick-date" options={{ presentation: 'modal' }} />
      <Stack.Screen name="appointments/pick-time" options={{ presentation: 'modal' }} />
      <Stack.Screen name="appointments/pick-services" options={{ presentation: 'transparentModal', animation: 'fade' }} />
      <Stack.Screen name="appointments/pick-client" options={{ presentation: 'transparentModal', animation: 'fade' }} />
      <Stack.Screen name="appointments/pick-worker" options={{ presentation: 'transparentModal', animation: 'fade' }} />
    </Stack>
  );
}
