import { View } from 'react-native';
import { router } from 'expo-router';

import { AppText, Button, Card, IconButton, NavIcon } from '../components/atoms';
import { FormGroup, FormHint, FormLabel, FormSelect } from '../components/forms';
import { formatIsoDateLong } from '../lib/clock';
import { useFormatTime } from '../lib/hourFormat';
import { createStyles, useTheme } from '../theme';
import {
  type DraftLine,
  removeDraftLine,
  shareDraftLine,
  useAppointmentDraft,
} from './appointmentDraft';

function pickWorker(lineKey: string) {
  router.push({ pathname: '/(app)/appointments/pick-worker', params: { line: lineKey } });
}

function pickServices() {
  router.push('/(app)/appointments/pick-services');
}

/**
 * Cliente, servicios (cada uno con su trabajador), fecha y hora de un turno, en el alta y en la
 * edición. Cada campo abre su selector, que escribe en el borrador compartido (appointmentDraft).
 * El precio no se muestra: al agendar no se puede estimar (decisión de Jean, 2026-12-23).
 */
export function AppointmentDraftFields() {
  const draft = useAppointmentDraft();
  const formatTime = useFormatTime();
  const styles = useStyles();

  return (
    <>
      <FormGroup>
        <FormLabel label="Cliente" required />
        <FormSelect
          value={draft.clientName ?? ''}
          placeholder="Elegir cliente"
          onPress={() => router.push('/(app)/appointments/pick-client')}
        />
      </FormGroup>

      <FormGroup>
        <FormLabel label="Servicios" required />
        {draft.lines.length === 0 ? (
          <FormSelect value="" placeholder="Elegir servicios" onPress={pickServices} />
        ) : (
          <View style={styles.lines}>
            {draft.lines.map((line) => (
              <DraftLineCard
                key={line.key}
                line={line}
                // Se reparte entre dos: una parte ya repartida no se vuelve a dividir.
                isShared={draft.lines.some(
                  (other) => other.key !== line.key && other.serviceId === line.serviceId,
                )}
              />
            ))}
            <Button variant="secondary" label="+ Agregar servicio" onPress={pickServices} />
          </View>
        )}
      </FormGroup>

      <FormGroup>
        <FormLabel label="Fecha" required />
        <FormSelect
          value={draft.date ? formatIsoDateLong(draft.date) : ''}
          placeholder="Elegir fecha"
          onPress={() => router.push('/(app)/appointments/pick-date')}
        />
      </FormGroup>

      <FormGroup>
        <FormLabel label="Hora" required />
        <FormSelect
          value={draft.time ? formatTime(draft.time) : ''}
          placeholder="Elegir hora"
          onPress={() => router.push('/(app)/appointments/pick-time')}
        />
      </FormGroup>
    </>
  );
}

/** Un servicio del turno: quién lo hace. */
function DraftLineCard({ line, isShared }: { line: DraftLine; isShared: boolean }) {
  const styles = useStyles();
  const { palette } = useTheme();

  const share = () => {
    const key = shareDraftLine(line.key);
    if (key) pickWorker(key);
  };

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <AppText variant="h3" style={styles.name}>
          {line.serviceName}
        </AppText>
        {line.workerId && !isShared ? (
          <IconButton
            icon={<NavIcon name="person-add-outline" size={18} color={palette.textSecondary} />}
            onPress={share}
            accessibilityLabel={`Repartir ${line.serviceName} con otro trabajador`}
          />
        ) : null}
        {line.hasPayments ? null : (
          <IconButton
            icon="✕"
            onPress={() => removeDraftLine(line.key)}
            accessibilityLabel={`Quitar ${line.serviceName}`}
          />
        )}
      </View>
      <FormSelect
        value={line.workerName ?? ''}
        placeholder="Elegir trabajador"
        avatar={line.workerName ? { name: line.workerName } : undefined}
        onPress={() => pickWorker(line.key)}
      />
      {line.hasPayments ? (
        <FormHint text="Tiene cobros: para quitarlo, anúlalos primero. Si cambias el trabajador, lo cobrado pasa a sumar a esa persona." />
      ) : null}
    </Card>
  );
}

const useStyles = createStyles((t) => ({
  lines: { gap: t.spacing.md },
  card: { padding: t.spacing.md, gap: t.spacing.sm },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: t.spacing.sm,
    minHeight: 36,
  },
  name: { flex: 1 },
}));
