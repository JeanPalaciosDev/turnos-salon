import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';

import { useAuth } from '../../src/auth/AuthProvider';
import { AppScreen, BusinessLocaleFields } from '../../src/components';
import { Button } from '../../src/components/atoms';
import {
  FormFooter,
  FormGroup,
  FormHint,
  FormInput,
  FormLabel,
} from '../../src/components/forms';
import { BrandBlock } from '../../src/components/detail';
import { createStyles } from '../../src/theme';

/**
 * Alta del negocio del owner (status needs-bootstrap). Moneda base y zona
 * horaria son selectores (SelectModal) para evitar entrada libre inválida.
 */
export default function BootstrapScreen() {
  const { completeOwnerBootstrap } = useAuth();
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('ARS');
  const [timezone, setTimezone] = useState('America/Argentina/Buenos_Aires');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const styles = useStyles();

  const onSubmit = async () => {
    setBusy(true);
    setError(null);
    try {
      await completeOwnerBootstrap({ name, baseCurrency: currency, timezone });
      router.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear el salón.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppScreen header={false}>
      <ScrollView contentContainerStyle={styles.body}>
        <BrandBlock tagline="Configura tu salón" />

        <FormGroup>
          <FormLabel label="Nombre del salón" required />
          <FormInput value={name} onChangeText={setName} placeholder="Mi Salón" />
        </FormGroup>

        <BusinessLocaleFields
          currency={currency}
          onCurrencyChange={setCurrency}
          timezone={timezone}
          onTimezoneChange={setTimezone}
        />

        {error ? <FormHint text={error} variant="error" /> : null}
      </ScrollView>

      <View style={styles.footerWrap}>
        <FormFooter>
          <Button
            variant="primary"
            label={busy ? 'Creando…' : 'Crear salón'}
            onPress={() => void onSubmit()}
            disabled={busy}
          />
        </FormFooter>
      </View>
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  body: { padding: t.spacing.xl, gap: t.spacing.lg, flexGrow: 1, justifyContent: 'center' },
  footerWrap: { paddingBottom: t.spacing.lg },
}));
