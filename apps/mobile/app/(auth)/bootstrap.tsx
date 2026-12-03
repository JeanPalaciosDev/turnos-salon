import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';

import { useAuth } from '../../src/auth/AuthProvider';
import { AppScreen } from '../../src/components/AppScreen';
import { Button } from '../../src/components/atoms';
import {
  FormFooter,
  FormGroup,
  FormHint,
  FormInput,
  FormLabel,
  FormSelect,
} from '../../src/components/forms';
import { SelectModal } from '../../src/components/modals';
import { CURRENCY_OPTIONS, currencyDisplay } from '../../src/components/modals/currencyOptions';
import {
  getTimezoneOptions,
  timezoneDisplay,
} from '../../src/components/modals/timezoneOptions';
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
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [timezoneOpen, setTimezoneOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const styles = useStyles();
  // Lista de zonas solo al abrir el selector (cacheada tras la primera vez).
  const timezoneOptions = timezoneOpen ? getTimezoneOptions() : [];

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

        <FormGroup>
          <FormLabel label="Moneda base" />
          <FormSelect
            value={currencyDisplay(currency)}
            placeholder="Elegir moneda"
            onPress={() => setCurrencyOpen(true)}
          />
        </FormGroup>

        <FormGroup>
          <FormLabel label="Zona horaria" />
          <FormSelect
            value={timezoneDisplay(timezone)}
            placeholder="Elegir zona horaria"
            onPress={() => setTimezoneOpen(true)}
          />
        </FormGroup>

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

      <SelectModal
        visible={currencyOpen}
        title="Moneda base"
        options={CURRENCY_OPTIONS}
        searchable
        searchPlaceholder="Buscar moneda..."
        selected={currency}
        onSelect={setCurrency}
        onClose={() => setCurrencyOpen(false)}
      />
      <SelectModal
        visible={timezoneOpen}
        title="Zona horaria"
        options={timezoneOptions}
        searchable
        searchPlaceholder="Buscar país o ciudad..."
        selected={timezone}
        onSelect={setTimezone}
        onClose={() => setTimezoneOpen(false)}
      />
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  body: { padding: t.spacing.xl, gap: t.spacing.lg, flexGrow: 1, justifyContent: 'center' },
  footerWrap: { paddingBottom: t.spacing.lg },
}));
