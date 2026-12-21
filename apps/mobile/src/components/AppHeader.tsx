import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { usePathname } from 'expo-router';

import { useAuth } from '../auth/AuthProvider';
import { goHome, isHomePath } from '../navigation/navigate';
import { createStyles } from '../theme';
import { SideNav } from './SideNav';
import { SyncIndicator } from './SyncIndicator';
import { NavIcon } from './atoms';

/**
 * Header real de la app (§6.1): botón de inicio a la izquierda fuera de la pantalla principal
 * y el botón de menú a la derecha (abre el side nav), con el indicador de sincronización al lado. El tema se cambia en Ajustes. Sin barra
 * de estado falsa — va debajo del área segura (AppScreen aplica el inset).
 */
export function AppHeader() {
  const [navOpen, setNavOpen] = useState(false);
  const styles = useStyles();
  const { profile } = useAuth();
  const pathname = usePathname();
  const isHome = isHomePath(pathname, profile?.role);

  return (
    <View style={styles.bar}>
      <View style={styles.leftGroup}>
        {!isHome && (
          <Pressable
            style={styles.iconBtn}
            onPress={() => goHome(profile?.role)}
            accessibilityLabel="Ir a la pantalla principal"
            accessibilityRole="button"
            hitSlop={6}
          >
            <NavIcon name="home-outline" size={22} />
          </Pressable>
        )}
      </View>

      <View style={styles.rightGroup}>
        <SyncIndicator />
        <Pressable
          style={styles.navBtn}
          onPress={() => setNavOpen(true)}
          accessibilityLabel="Menú de navegación"
          accessibilityRole="button"
          hitSlop={6}
        >
          <NavIcon name="menu-outline" size={24} />
        </Pressable>
      </View>

      <SideNav visible={navOpen} onClose={() => setNavOpen(false)} />
    </View>
  );
}

const useStyles = createStyles((t) => ({
  bar: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: t.spacing.xl,
    // El header se declara arriba del cuerpo de la pantalla: AppScreen lo
    // renderiza ANTES del body, así que sin esto el contenido pintaba encima
    // del panel de tema y le robaba los clics.
    zIndex: 20,
  },
  leftGroup: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.md, minHeight: 44 },
  // El indicador de sincronización tiene su espacio fijo junto al menú: no desplaza nada.
  rightGroup: { flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: t.radius.control,
    borderWidth: 1,
    borderColor: t.palette.borderSubtle,
    backgroundColor: t.palette.bgSunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brush: { fontSize: 22 },
  navBtn: {
    width: 44,
    height: 44,
    borderRadius: t.radius.control,
    borderWidth: 1,
    borderColor: t.palette.borderSubtle,
    backgroundColor: t.palette.bgSunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: { fontSize: 16, color: t.palette.textPrimary, letterSpacing: 2 },
}));
