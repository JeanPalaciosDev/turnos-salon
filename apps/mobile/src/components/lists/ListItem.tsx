import React, { useRef } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Avatar } from '../atoms/Avatar';
import { createStyles } from '../../theme';
import type { RowAnchor } from './RowActionMenu';

interface ListItemProps {
  avatar?: { name: string; colorIndex?: number };
  title: string;
  subtitle?: string;
  /** Abre el menú de acciones junto al botón ⋯, con la posición del botón en pantalla. */
  onMenu?: (anchor: RowAnchor) => void;
  /** Marca la fila como inactiva: se atenúa y el subtítulo indica "Inactivo". */
  inactive?: boolean;
  /** Etiqueta corta junto al nombre (por ejemplo, estado de vinculación). */
  badge?: { label: string; tone: 'positive' | 'neutral' };
}

export function ListItem({ avatar, title, subtitle, onMenu, inactive = false, badge }: ListItemProps) {
  const styles = useStyles();
  const subtitleText = inactive ? [subtitle, 'Inactivo'].filter(Boolean).join(' · ') : subtitle;
  const menuRef = useRef<View>(null);

  const openMenu = () => {
    menuRef.current?.measureInWindow((x, y, width, height) => onMenu?.({ x, y, width, height }));
  };

  return (
    <View style={styles.row}>
      {avatar && (
        <View style={inactive ? styles.dimmed : undefined}>
          <Avatar name={avatar.name} size={32} colorIndex={avatar.colorIndex} />
        </View>
      )}
      <View style={styles.content}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, inactive && styles.titleInactive]} numberOfLines={1}>
            {title}
          </Text>
          {badge ? (
            <Text
              style={[styles.badge, badge.tone === 'positive' ? styles.badgePositive : styles.badgeNeutral]}
            >
              {badge.label}
            </Text>
          ) : null}
        </View>
        {subtitleText ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitleText}
          </Text>
        ) : null}
      </View>
      {onMenu ? (
        <Pressable
          ref={menuRef}
          onPress={openMenu}
          style={({ pressed }) => [styles.menuButton, pressed && styles.menuButtonPressed]}
          accessibilityRole="button"
          accessibilityLabel={`Más acciones de ${title}`}
          hitSlop={4}
        >
          <Text style={styles.menuIcon}>⋯</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = createStyles((t) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.md,
    paddingVertical: t.spacing.md,
    paddingLeft: t.spacing.xl,
    paddingRight: t.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: t.palette.borderSubtle,
    backgroundColor: t.palette.bgSurface,
  },
  content: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: t.typeScale.h3.fontSize,
    lineHeight: t.typeScale.h3.lineHeight,
    fontFamily: t.typeScale.h3.fontFamily,
    color: t.palette.textPrimary,
  },
  titleInactive: {
    color: t.palette.textMuted,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.spacing.sm,
  },
  badge: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    paddingHorizontal: t.spacing.sm,
    paddingVertical: 2,
    borderRadius: t.radius.pill,
    overflow: 'hidden',
  },
  badgePositive: {
    color: t.palette.textPrimary,
    backgroundColor: t.palette.bgSunken,
  },
  badgeNeutral: {
    color: t.palette.textSecondary,
    backgroundColor: t.palette.bgSunken,
  },
  dimmed: {
    opacity: 0.5,
  },
  subtitle: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
  menuButton: {
    width: 48,
    height: 48,
    borderRadius: t.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuButtonPressed: {
    backgroundColor: t.palette.bgSunken,
  },
  menuIcon: {
    fontSize: 26,
    lineHeight: 28,
    color: t.palette.textSecondary,
  },
}));
