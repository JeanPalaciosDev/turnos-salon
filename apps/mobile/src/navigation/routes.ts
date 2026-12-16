/**
 * Manifiesto único de rutas del side nav (§6.3).
 *
 * Agregar una pantalla al nav se hace SOLO aquí: el componente SideNav no se toca.
 * Cada ruta declara los roles que la ven (`roles`) y, si depende de una función del negocio,
 * cuál (`feature`); `navRoutesFor` filtra por las dos cosas.
 *
 * Splash, Login, Crear cuenta y todas las pantallas de alta/edición/detalle y
 * los modales NO van en el nav: se llega a ellas navegando desde adentro.
 */
import type {NavIconName} from '../components/atoms';

export type NavRole = 'owner' | 'worker';

export interface NavRoute {
  label: string;
  href: string;
  icon: NavIconName;
  /** Roles que ven el enlace. Sin `roles` lo ven todos. */
  roles?: NavRole[];
  /** Función del negocio que debe estar activa para mostrar el enlace. */
  feature?: NavFeature;
}

/** Funciones opcionales del negocio que esconden su pantalla cuando están apagadas. */
export type NavFeature = 'commissions';

export const NAV_ROUTES: NavRoute[] = [
  { label: 'Inicio', href: '/(app)/owner', icon: 'home-outline', roles: ['owner'] },
  { label: 'Agenda semanal', href: '/(app)/agenda', icon: 'calendar-outline' },
  { label: 'Servicios', href: '/(app)/services', icon: 'cut-outline', roles: ['owner'] },
  { label: 'Trabajadores', href: '/(app)/workers', icon: 'people-outline', roles: ['owner'] },
  { label: 'Clientes', href: '/(app)/clients', icon: 'person-circle-outline', roles: ['owner'] },
  { label: 'Comisiones', href: '/(app)/commissions', icon: 'cash-outline', roles: ['owner'], feature: 'commissions' },
  { label: 'Cierre del día', href: '/(app)/day-closing', icon: 'checkmark-done-outline', roles: ['owner'] },
  { label: 'Estadísticas', href: '/(app)/stats', icon: 'stats-chart-outline', roles: ['owner'] },
  { label: 'Mis días', href: '/(app)/my-days', icon: 'wallet-outline', roles: ['worker'] },
  // El trabajador ve solo "Apariencia" (tema del dispositivo); los datos del negocio son del dueño.
  { label: 'Ajustes', href: '/(app)/settings', icon: 'settings-outline' },
  { label: 'Cerrar sesión', href: '/(auth)/login', icon: 'log-out-outline' },
];

/**
 * Enlaces visibles para un rol y las funciones activas del negocio. Sin rol conocido no se muestra
 * ninguna sección restringida; una función apagada esconde su enlace (la pantalla redirige igual).
 */
export function navRoutesFor(role: NavRole | undefined, features: NavFeature[] = []): NavRoute[] {
  return NAV_ROUTES.filter(
    (r) =>
      (!r.roles || (role !== undefined && r.roles.includes(role))) &&
      (!r.feature || features.includes(r.feature)),
  );
}
