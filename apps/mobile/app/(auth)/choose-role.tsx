import { Pressable, View } from 'react-native';
import {router} from 'expo-router';

import {AppScreen} from '../../src/components';
import {BrandBlock} from '../../src/components/detail';
import { AppText, NavIcon } from '../../src/components/atoms';
import {createStyles} from '../../src/theme';

/**
 * Pantalla de elección de rol post-registro. Aparece cuando el usuario
 * no tiene perfil (status === 'needs-bootstrap'). Dos caminos:
 * dueño de salón → bootstrap, profesional → link-worker.
 */
export default function ChooseRoleScreen() {
  const styles = useStyles();

  return (
    <AppScreen header={false}>
      <View style={styles.container}>
        <BrandBlock tagline="¿Cómo vas a usar la app?"/>

        <View style={styles.cards}>
          <Pressable
            style={({pressed}) => [styles.card, pressed && styles.cardPressed]}
            onPress={() => router.push('/(auth)/bootstrap')}
            accessibilityRole="button"
          >
            <NavIcon name="storefront-outline" size={36} />
            <AppText variant="h3" align="center">Soy dueño de un salón</AppText>
            <AppText tone="secondary" align="center">
              Crea tu salón, agrega trabajadores y gestiona la agenda.
            </AppText>
          </Pressable>

          <Pressable
            style={({pressed}) => [styles.card, pressed && styles.cardPressed]}
            onPress={() => router.push('/(auth)/link-worker')}
            accessibilityRole="button"
          >
            <NavIcon name="cut-outline" size={36} />
            <AppText variant="h3" align="center">Soy profesional</AppText>
            <AppText tone="secondary" align="center">
              Ingresa el código que te dio el dueño del salón para vincularte.
            </AppText>
          </Pressable>
        </View>
      </View>
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  container: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: t.spacing.xl,
    gap: t.spacing.xxl,
  },
  cards: {
    gap: t.spacing.lg,
  },
  card: {
    backgroundColor: t.palette.bgSurface,
    borderWidth: 1,
    borderColor: t.palette.borderSubtle,
    borderRadius: t.radius.card,
    padding: t.spacing.xl,
    gap: t.spacing.sm,
    alignItems: 'center',
    shadowColor: t.palette.shadowColor,
    shadowOffset: {width: 0, height: 2},
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  cardPressed: {
    backgroundColor: t.palette.bgSunken,
    borderColor: t.palette.borderStrong,
  },
}));
