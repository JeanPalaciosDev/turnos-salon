import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import * as Contacts from 'expo-contacts';

import { useAuth } from '../../../src/auth/AuthProvider';
import { SelectModal, type SelectOption } from '../../../src/components/modals';
import {
  ClientValidationError,
  createClient,
} from '../../../src/clients/clientRepository';
import { AppScreen } from '../../../src/components/AppScreen';
import { Button } from '../../../src/components/atoms';
import {
  FormFooter,
  FormGroup,
  FormHeaderRow,
  FormHint,
  FormInput,
  FormLabel,
} from '../../../src/components/forms';
import { createStyles } from '../../../src/theme';

/**
 * Pantalla 20 — Clientes, Nuevo (§8.6). Conectada a createClient.
 * Nota: la base actual no tiene columna email; el diseño lo pide, así que se
 * guarda en `notes` hasta que se agregue una columna dedicada (ver README §11).
 */
export default function ClientNewScreen() {
  const { profile, syncNow } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [contactOptions, setContactOptions] = useState<SelectOption[]>([]);
  const [contactsOpen, setContactsOpen] = useState(false);
  const styles = useStyles();

  // Lee la agenda (solo contactos con teléfono) y abre el selector con búsqueda.
  const onImportContacts = async () => {
    const { status } = await Contacts.requestPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Sin acceso a contactos', 'Activa el permiso de contactos en Ajustes del teléfono.');
      return;
    }
    const { data } = await Contacts.getContactsAsync({
      fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers],
    });
    const options: SelectOption[] = data
      .filter((c) => c.name && c.phoneNumbers?.[0]?.number)
      .map((c) => ({
        value: c.id ?? c.name,
        label: c.name,
        subtitle: c.phoneNumbers?.[0]?.number,
      }));
    setContactOptions(options);
    setContactsOpen(true);
  };

  const onPickContact = (value: string) => {
    const picked = contactOptions.find((o) => o.value === value);
    if (!picked) return;
    setName(picked.label);
    setPhone(picked.subtitle ?? '');
  };

  const onSave = async () => {
    if (!profile) return;
    setBusy(true);
    setErrors([]);
    try {
      await createClient(profile, {
        name,
        phone: phone.trim() || undefined,
        notes: email.trim() ? `Email: ${email.trim()}` : undefined,
      });
      await syncNow();
      router.back();
    } catch (e) {
      if (e instanceof ClientValidationError) setErrors(e.messages);
      else setErrors([e instanceof Error ? e.message : 'No se pudo guardar el cliente.']);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppScreen header={false}>
      <FormHeaderRow title="Nuevo cliente" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.body}>
        <Button variant="secondary" label="Importar desde contactos" onPress={() => void onImportContacts()} />

        <FormGroup>
          <FormLabel label="Nombre" required />
          <FormInput value={name} onChangeText={setName} placeholder="Nombre del cliente" />
        </FormGroup>

        <FormGroup>
          <FormLabel label="Teléfono" optional />
          <FormInput
            value={phone}
            onChangeText={setPhone}
            placeholder="Ej. 11 2345 6789"
            keyboardType="phone-pad"
          />
        </FormGroup>

        <FormGroup>
          <FormLabel label="Email" optional />
          <FormInput
            value={email}
            onChangeText={setEmail}
            placeholder="cliente@correo.com"
            keyboardType="email-address"
          />
        </FormGroup>

        {errors.map((msg) => (
          <FormHint key={msg} text={msg} variant="error" />
        ))}
      </ScrollView>

      <SelectModal
        visible={contactsOpen}
        title="Elegir contacto"
        options={contactOptions}
        searchable
        searchPlaceholder="Buscar contacto..."
        selected=""
        onSelect={onPickContact}
        onClose={() => setContactsOpen(false)}
      />

      <View style={styles.footerWrap}>
        <FormFooter>
          <Button
            variant="primary"
            label={busy ? 'Guardando…' : 'Guardar cliente'}
            onPress={() => void onSave()}
            disabled={busy || !profile}
          />
          <Button variant="secondary" label="Cancelar" onPress={() => router.back()} />
        </FormFooter>
      </View>
    </AppScreen>
  );
}

const useStyles = createStyles((t) => ({
  body: { padding: t.spacing.xl, gap: t.spacing.xs },
  footerWrap: { paddingBottom: t.spacing.lg },
}));
