import { View } from 'react-native';

import { Chip } from '../components/atoms';
import { FormGroup, FormHint, FormLabel } from '../components/forms';
import type { ServiceModel } from '../database';
import { createStyles } from '../theme';

/** "Corte, Color" o "Todos los servicios" si no se eligió ninguno (vacío = hace todos). */
export function workerServicesLabel(serviceIds: string[], names: Map<string, string>): string {
  const known = serviceIds.map((id) => names.get(id)).filter((name): name is string => !!name);
  return known.length > 0 ? known.join(', ') : 'Todos los servicios';
}

interface WorkerServicesFieldProps {
  /** Servicios activos del negocio. */
  services: ServiceModel[];
  selected: string[];
  onChange: (serviceIds: string[]) => void;
}

/** Servicios que hace un trabajador: un chip por servicio activo, se marcan y desmarcan. */
export function WorkerServicesField({ services, selected, onChange }: WorkerServicesFieldProps) {
  const styles = useStyles();
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  return (
    <FormGroup>
      <FormLabel label="Servicios que hace" optional />
      {services.length === 0 ? (
        <FormHint text="Aún no hay servicios activos." />
      ) : (
        <View style={styles.chips}>
          {services.map((s) => (
            <Chip key={s.id} label={s.name} selected={selected.includes(s.id)} onPress={() => toggle(s.id)} />
          ))}
        </View>
      )}
      <FormHint text="Si no eliges ninguno, puede hacer todos. Al crear un turno con este trabajador solo aparecen estos, con la opción de ver todos." />
    </FormGroup>
  );
}

const useStyles = createStyles((t) => ({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm },
}));
