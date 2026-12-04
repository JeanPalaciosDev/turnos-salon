import { Alert, Linking } from 'react-native';

/**
 * Enlaces del sistema para contactar a un cliente por su teléfono.
 * WhatsApp exige el número completo con código de país; si el número guardado no
 * lo tiene, el enlace puede no abrir el chat correcto.
 */
export function openCall(phone: string): void {
  void Linking.openURL(`tel:${phone.replace(/\s/g, '')}`);
}

export function openSms(phone: string): void {
  void Linking.openURL(`sms:${phone.replace(/\s/g, '')}`);
}

export function openWhatsApp(phone: string): void {
  // ponytail: sin código de país no hay forma de saber el país; no abrir un número equivocado.
  if (!phone.trim().startsWith('+')) {
    Alert.alert('Falta el código de país', 'Edita el teléfono del cliente y escríbelo con +código de país, por ejemplo +53…');
    return;
  }
  const digits = phone.replace(/\D/g, '');
  void Linking.openURL(`https://wa.me/${digits}`);
}
