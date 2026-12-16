import { Alert, Linking, Share } from 'react-native';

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

/**
 * Abre WhatsApp con un mensaje ya escrito. Con +código de país va directo al chat del número;
 * sin él (así se guardan muchos teléfonos) abre el menú de compartir del sistema para que se
 * elija WhatsApp y el contacto, en lugar de adivinar el país.
 */
export function sendWhatsAppMessage(phone: string | undefined, message: string): void {
  if (phone?.trim().startsWith('+')) {
    const digits = phone.replace(/\D/g, '');
    void Linking.openURL(`https://wa.me/${digits}?text=${encodeURIComponent(message)}`);
    return;
  }
  void Share.share({ message });
}
