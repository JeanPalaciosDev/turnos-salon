import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { useAuth } from '../../src/auth/AuthProvider';
import {
  updateBusinessSettings,
  useBusinessSettings,
} from '../../src/business/businessSettingsRepository';
import { setCommissionsEnabled } from '../../src/commissions/commissionRepository';
import { useCommissionsEnabled } from '../../src/lib/businessConfig';
import { setHourFormat, useHourFormat } from '../../src/lib/hourFormat';
import { errorMessages } from '../../src/lib/errors';
import { AppScreen, BusinessLocaleFields, ThemePanel } from '../../src/components';
import { AccountPanel } from '../../src/components/AccountPanel';
import { ExchangeRatesPanel } from '../../src/components/ExchangeRatesPanel';
import { AppText, Button, SegmentedControl } from '../../src/components/atoms';
import { HomeHeader, SectionHeading } from '../../src/components/detail';
import {
  FormGroup,
  FormHint,
  FormInput,
  FormLabel,
  ToggleRow,
} from '../../src/components/forms';
import { createStyles } from '../../src/theme';

const HOUR_FORMATS = [
  { value: '12h', label: '3:30 PM' },
  { value: '24h', label: '15:30' },
] as const;

/**
 * Ajustes. Apariencia (tema y formato de hora del dispositivo) para cualquier rol. Solo el owner ve
 * los datos del negocio y el interruptor de comisiones, que se guardan por RPC
 * (online) y disparan un sync para confirmar el valor.
 */
export default function SettingsScreen() {
  const { profile, syncNow, syncStatus, syncErrorMessage } = useAuth();
  const commissionsEnabled = useCommissionsEnabled(profile);
  const hourFormat = useHourFormat();
  const styles = useStyles();
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('ARS');
  const [timezone, setTimezone] = useState('America/Argentina/Buenos_Aires');
  const [dirty, setDirty] = useState(false);
  const [businessSaving, setBusinessSaving] = useState(false);
  const [businessErrors, setBusinessErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);

  const savedSettings = useBusinessSettings(profile);

  useEffect(() => {
    if (!savedSettings || dirty) return;
    setName(savedSettings.name);
    setCurrency(savedSettings.baseCurrency);
    setTimezone(savedSettings.timezone);
  }, [savedSettings, dirty]);

  const onSaveBusiness = async () => {
    // Sin la configuración descargada, el formulario tiene valores de ejemplo: guardarlos
    // pisaría la moneda base y la zona horaria reales del negocio (F5).
    if (!profile || businessSaving || !savedSettings) return;
    setBusinessSaving(true);
    setBusinessErrors([]);
    setSaved(false);
    try {
      await updateBusinessSettings(profile, { name, baseCurrency: currency, timezone });
      void syncNow();
      setDirty(false);
      setSaved(true);
    } catch (error) {
      setBusinessErrors(errorMessages(error, 'No se pudo guardar. Intenta de nuevo.'));
    } finally {
      setBusinessSaving(false);
    }
  };

  /** Un cambio sin guardar: deja de seguir la configuración sincronizada. */
  const markDirty = () => {
    setDirty(true);
    setSaved(false);
  };

  const isOwner = profile?.role === 'owner';

  const onToggleCommissions = async (next: boolean) => {
    if (!profile || saving) return;
    setSaving(true);
    try {
      await setCommissionsEnabled(profile, next);
      void syncNow();
    } catch (error) {
      Alert.alert(
        'No se pudo guardar',
        error instanceof Error ? error.message : 'Intenta de nuevo.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppScreen>
      <ScrollView contentContainerStyle={styles.scroll}>
        <HomeHeader
          greeting="Ajustes"
          subgreeting={isOwner ? 'Configuración del negocio' : 'Preferencias de este dispositivo'}
        />

        <SectionHeading title="Tu cuenta" />
        <View style={styles.section}>
          <AccountPanel />
        </View>

        <SectionHeading title="Apariencia" />
        <View style={styles.section}>
          <ThemePanel />
          <FormGroup>
            <FormLabel label="Formato de hora" />
            <SegmentedControl options={HOUR_FORMATS} selected={hourFormat} onSelect={setHourFormat} />
          </FormGroup>
          <AppText variant="small" tone="secondary">
            El tema y el formato de hora se guardan solo en este dispositivo.
          </AppText>
        </View>

        {isOwner ? (
        <>
        <SectionHeading title="Negocio" />
        <View style={styles.section}>
          <FormGroup>
            <FormLabel label="Nombre del salón" required />
            <FormInput
              value={name}
              onChangeText={(v) => {
                setName(v);
                markDirty();
              }}
              placeholder="Mi Salón"
            />
          </FormGroup>
          <BusinessLocaleFields
            currency={currency}
            onCurrencyChange={(v) => {
              setCurrency(v);
              markDirty();
            }}
            currencyHint="Los servicios y cobros ya registrados conservan su moneda."
            timezone={timezone}
            onTimezoneChange={(v) => {
              setTimezone(v);
              markDirty();
            }}
          />
          {businessErrors.map((msg) => (
            <FormHint key={msg} text={msg} variant="error" />
          ))}
          {saved ? <FormHint text="Ajustes guardados." /> : null}
          {savedSettings ? null : (
            <FormHint
              text="Todavía no se descargaron los ajustes del negocio. Conéctate a internet y espera unos segundos."
              variant="error"
            />
          )}
          {syncStatus === 'error' ? (
            <FormHint
              text={`No se pudo sincronizar: ${syncErrorMessage ?? 'error desconocido'}. Los ajustes guardados aparecerán aquí cuando vuelva la sincronización.`}
              variant="error"
            />
          ) : null}
          <Button
            variant="primary"
            label={businessSaving ? 'Guardando…' : 'Guardar ajustes'}
            onPress={() => void onSaveBusiness()}
            disabled={businessSaving || !savedSettings}
          />
        </View>

        <SectionHeading title="Monedas aceptadas" />
        <View style={styles.section}>
          {profile ? (
            <ExchangeRatesPanel
              profile={profile}
              settings={savedSettings ?? null}
              onSaved={() => void syncNow()}
            />
          ) : null}
        </View>

        <SectionHeading title="Comisiones" />
        <View style={styles.section}>
          <ToggleRow
            label="Usar comisiones"
            value={commissionsEnabled}
            onValueChange={(value) => void onToggleCommissions(value)}
          />
          <AppText variant="small" tone="secondary">
            Activa el cálculo de comisiones por trabajador y el panel de ingresos
            del negocio. Puedes desactivarlo cuando quieras.
          </AppText>
        </View>
        </>
        ) : null}
      </ScrollView>
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  scroll: { paddingBottom: t.spacing.xxl },
  section: {
    paddingHorizontal: t.spacing.xl,
    gap: t.spacing.xs,
  },
}));
