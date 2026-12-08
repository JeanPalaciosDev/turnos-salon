/**
 * Manifiesto único de rutas del side nav (§6.3).
 *
 * Agregar una pantalla al nav se hace SOLO acá — el componente SideNav no se toca.
 * Cuando llegue el sistema de roles, este es el único punto donde se filtra
 * (agregar un campo `roles?` y filtrar en SideNav).
 *
 * Splash, Login, Crear cuenta y todas las pantallas de alta/edición/detalle y
 * los modales NO van en el nav: se llega a ellas navegando desde adentro.
 */
import type {NavIconName} from '../components/atoms/NavIcon';

export type NavRole = 'owner' | 'worker';

export interface NavRoute {
  label: string;
  href: string;
  icon: NavIconName;
  /** Roles que ven el enlace. Sin `roles` lo ven todos. */
  roles?: NavRole[];
}

export const NAV_ROUTES: NavRoute[] = [
  { label: 'Inicio', href: '/(app)/owner', icon: 'home-outline', roles: ['owner'] },
  { label: 'Inicio', href: '/(app)/worker', icon: 'person-outline', roles: ['worker'] },
  { label: 'Agenda semanal', href: '/(app)/agenda', icon: 'calendar-outline' },
  { label: 'Servicios', href: '/(app)/services', icon: 'cut-outline', roles: ['owner'] },
  { label: 'Trabajadores', href: '/(app)/workers', icon: 'people-outline', roles: ['owner'] },
  { label: 'Clientes', href: '/(app)/clients', icon: 'person-circle-outline', roles: ['owner'] },
  { label: 'Comisiones', href: '/(app)/commissions', icon: 'cash-outline', roles: ['owner'] },
  { label: 'Ajustes', href: '/(app)/settings', icon: 'settings-outline', roles: ['owner'] },
  { label: 'Cerrar sesión', href: '/(auth)/login', icon: 'log-out-outline' },
];

/** Enlaces visibles para un rol. Sin rol conocido no se muestra ninguna sección restringida. */
export function navRoutesFor(role: NavRole | undefined): NavRoute[] {
  return NAV_ROUTES.filter((r) => !r.roles || (role !== undefined && r.roles.includes(role)));
}
