import type {ComponentProps} from 'react';
import {Ionicons} from '@expo/vector-icons';

import {useTheme} from '../../theme';

/** Nombres válidos de icono Ionicons. Reemplaza los emojis usados como iconos de navegación. */
export type NavIconName = ComponentProps<typeof Ionicons>['name'];

interface NavIconProps {
  name: NavIconName;
  size?: number;
  color?: string;
}

/** Icono vectorial del design system: color del tema por defecto. */
export function NavIcon({name, size = 22, color}: NavIconProps) {
  const {palette} = useTheme();
  return <Ionicons name={name} size={size} color={color ?? palette.textPrimary} />;
}
