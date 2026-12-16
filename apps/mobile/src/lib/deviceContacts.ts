import { Alert } from 'react-native';
import * as Contacts from 'expo-contacts';
import { buildContactChoices } from '@turnos/core';

import type { SelectOption } from '../components/modals';

/** Aviso bajo el campo Teléfono cuando el número no tiene código de país (F12). */
export const PHONE_WITHOUT_COUNTRY_HINT =
  'Sin código de país. Llamar y enviar SMS funciona, pero WhatsApp necesita el número con +código de país.';

/**
 * Lee la agenda del teléfono y arma las opciones del selector de contactos: una por teléfono
 * distinto, sin duplicados y prefiriendo el número con código de país (buildContactChoices).
 * Devuelve null si no hay permiso (ya avisado con una alerta).
 */
export async function loadContactOptions(): Promise<SelectOption[] | null> {
  const { status } = await Contacts.requestPermissionsAsync();
  if (status !== Contacts.PermissionStatus.GRANTED) {
    Alert.alert('Sin acceso a contactos', 'Activa el permiso de contactos en Ajustes del teléfono.');
    return null;
  }
  const { data } = await Contacts.getContactsAsync({
    fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers],
  });
  return buildContactChoices(data).map((choice) => ({
    value: choice.value,
    label: choice.name,
    subtitle: choice.phone,
  }));
}
