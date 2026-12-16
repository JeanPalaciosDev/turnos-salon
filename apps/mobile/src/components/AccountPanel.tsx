import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { accountName, updateAccountName } from '../auth/accountName';
import { useAuth } from '../auth/AuthProvider';
import { errorMessages } from '../lib/errors';
import { createStyles } from '../theme';
import { Button } from './atoms';
import { FormGroup, FormHint, FormInput, FormLabel } from './forms';

/** Ajustes → Tu cuenta: nombre de la persona (editable, en línea) y el email con que entra. */
export function AccountPanel() {
  const { session } = useAuth();
  const saved = accountName(session);
  const [name, setName] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const styles = useStyles();

  // Si la sesión cambia (otro dispositivo, USER_UPDATED), mostrar el nombre vigente.
  useEffect(() => setName(saved), [saved]);

  const onSave = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await updateAccountName(name);
      setMessage({ text: 'Nombre guardado.', error: false });
    } catch (e) {
      setMessage({ text: errorMessages(e, 'No se pudo guardar el nombre.')[0], error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.panel}>
      <FormGroup>
        <FormLabel label="Tu nombre" />
        <FormInput value={name} onChangeText={setName} placeholder="Ej: Martina Ríos" />
        {session?.user.email ? <FormHint text={`Entras con ${session.user.email}.`} /> : null}
        {message ? <FormHint text={message.text} variant={message.error ? 'error' : 'default'} /> : null}
      </FormGroup>
      <Button
        variant="secondary"
        label={busy ? 'Guardando…' : 'Guardar nombre'}
        onPress={() => void onSave()}
        disabled={busy || name.trim() === saved || name.trim() === ''}
      />
    </View>
  );
}

const useStyles = createStyles((t) => ({
  panel: { gap: t.spacing.sm },
}));
