import { DatabaseProvider } from '@nozbe/watermelondb/react';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from '../src/auth/AuthProvider';
import { database } from '../src/database';
import { ThemeProvider, useTheme } from '../src/theme';

/** Barra de estado y fondo de navegación según el modo y la paleta activos. */
function ThemedRoot() {
  const { mode, palette } = useTheme();
  return (
    <>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.bgBase } }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(app)" />
        <Stack.Screen name="(dev)" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    'Fraunces-SemiBold': require('../assets/fonts/Fraunces-SemiBold.ttf') as number,
    'Fraunces-Regular': require('../assets/fonts/Fraunces-Regular.ttf') as number,
    'PublicSans-Regular': require('../assets/fonts/PublicSans-Regular.ttf') as number,
    'PublicSans-Medium': require('../assets/fonts/PublicSans-Medium.ttf') as number,
    'PublicSans-SemiBold': require('../assets/fonts/PublicSans-SemiBold.ttf') as number,
  });

  // Esperar a que las fuentes carguen para evitar el salto de tipografía.
  // Si fallan, seguimos igual con la fuente del sistema en vez de bloquear la app.
  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <DatabaseProvider database={database}>
            <ThemedRoot />
          </DatabaseProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
