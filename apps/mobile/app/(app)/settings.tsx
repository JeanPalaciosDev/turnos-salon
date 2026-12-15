import { useEffect, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';

import { useAuth } from '../../src/auth/AuthProvider';
import {
  BusinessSettingsValidationError,
  updateBusinessSettings,
  useBusinessSettings,
} from '../../src/business/businessSettingsRepository';
import { setCommissionsEnabled } from '../../src/commissions/commissionRepository';
import { useCommissionsEnabled } from '../../src/lib/businessConfig';
import { AppScreen } from '../../src/components/AppScreen';
import { ExchangeRatesPanel } from '../../src/components/ExchangeRatesPanel';
import { ThemePanel } from '../../src/components/ThemePanel';
import { Button } from '../../src/components/atoms';
import { HomeHeader, SectionHeading } from '../../src/components/detail';
import {
  FormGroup,
  FormHint,
  FormInput,
  FormLabel,
  FormSelect,
  ToggleRow,
} from '../../src/components/forms';
import { SelectModal, type SelectOption } from '../../src/components/modals';
import { CURRENCY_OPTIONS, currencyDisplay } from '../../src/components/modals/currencyOptions';
import {
  getTimezoneOptions,
  timezoneDisplay,
} from '../../src/components/modals/timezoneOptions';
import { createStyles } from '../../src/theme';

/**
 * Ajustes. Apariencia (tema del dispositivo) para cualquier rol. Solo el owner ve
 * los datos del negocio y el interruptor de comisiones, que se guardan por RPC
 * (online) y disparan un sync para confirmar el valor.
 */
export default function SettingsScreen() {
  const { profile, syncNow, syncStatus, syncErrorMessage } = useAuth();
  const commissionsEnabled = useCommissionsEnabled(profile);
  const styles = useStyles();
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('ARS');
  const [timezone, setTimezone] = useState('America/Argentina/Buenos_Aires');
  const [dirty, setDirty] = useState(false);
  const [businessSaving, setBusinessSaving] = useState(false);
  const [businessErrors, setBusinessErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [timezoneOpen, setTimezoneOpen] = useState(false);
  // La lista de zonas se calcula solo al abrir el selector (ver onPress más abajo).
  const [timezoneOptions, setTimezoneOptions] = useState<SelectOption[]>([]);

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
      if (error instanceof BusinessSettingsValidationError) setBusinessErrors(error.messages);
      else
        setBusinessErrors([
          error instanceof Error ? error.message : 'No se pudo guardar. Intenta de nuevo.',
        ]);
    } finally {
      setBusinessSaving(false);
    }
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

        <SectionHeading title="Apariencia" />
        <View style={styles.section}>
          <ThemePanel />
          <Text style={styles.hint}>El tema se guarda solo en este dispositivo.</Text>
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
                setDirty(true);
                setSaved(false);
              }}
              placeholder="Mi Salón"
            />
          </FormGroup>
          <FormGroup>
            <FormLabel label="Moneda base" />
            <FormSelect
              value={currencyDisplay(currency)}
              placeholder="Elegir moneda"
              onPress={() => setCurrencyOpen(true)}
            />
            <FormHint text="Los servicios y cobros ya registrados conservan su moneda." />
          </FormGroup>
          <FormGroup>
            <FormLabel label="Zona horaria" />
            <FormSelect
              value={timezoneDisplay(timezone)}
              placeholder="Elegir zona horaria"
              onPress={() => {
                setTimezoneOptions(getTimezoneOptions());
                setTimezoneOpen(true);
              }}
            />
          </FormGroup>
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

        <SectionHeading title="Tasas de cambio" />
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
            onValueChange={onToggleCommissions}
          />
          <Text style={styles.hint}>
            Activa el cálculo de comisiones por trabajador y el panel de ingresos
            del negocio. Puedes desactivarlo cuando quieras.
          </Text>
        </View>
        </>
        ) : null}
      </ScrollView>

      <SelectModal
        visible={currencyOpen}
        title="Moneda base"
        options={CURRENCY_OPTIONS}
        searchable
        searchPlaceholder="Buscar moneda..."
        selected={currency}
        onSelect={(v) => {
          setCurrency(v);
          setDirty(true);
          setSaved(false);
        }}
        onClose={() => setCurrencyOpen(false)}
      />
      <SelectModal
        visible={timezoneOpen}
        title="Zona horaria"
        options={timezoneOptions}
        searchable
        searchPlaceholder="Buscar país o ciudad..."
        selected={timezone}
        onSelect={(v) => {
          setTimezone(v);
          setDirty(true);
          setSaved(false);
        }}
        onClose={() => setTimezoneOpen(false)}
      />
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  scroll: { paddingBottom: t.spacing.xxl },
  section: {
    paddingHorizontal: t.spacing.xl,
    gap: t.spacing.xs,
  },
  hint: {
    fontSize: t.typeScale.small.fontSize,
    lineHeight: t.typeScale.small.lineHeight,
    fontFamily: t.typeScale.small.fontFamily,
    color: t.palette.textSecondary,
  },
}));
