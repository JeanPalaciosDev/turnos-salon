import React from 'react';
import { Text, View } from 'react-native';

import { useTheme } from '../../theme';

interface AvatarProps {
  name: string;
  size?: number;
  /** Índice 0-2 → personColors. */
  colorIndex?: number;
}

/** Índice estable (0-2) derivado del nombre: cada persona conserva su color. */
function colorIndexFromName(name: string): number {
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return sum % 3;
}

export function Avatar({ name, size = 40, colorIndex }: AvatarProps) {
  const { personColors, typeScale } = useTheme();
  const bg = personColors[(colorIndex ?? colorIndexFromName(name)) % 3];
  const initial = (name.charAt(0) || '?').toUpperCase();
  const fontSize = Math.round(size * 0.4);

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{
          fontSize,
          lineHeight: size,
          color: '#FFFFFF',
          fontFamily: typeScale.h2.fontFamily,
          textAlign: 'center',
        }}
      >
        {initial}
      </Text>
    </View>
  );
}
