import { DeleteRecordModal } from '../../../../src/components/modals';
import { deleteService } from '../../../../src/services/serviceRepository';

/**
 * Pantalla 8 — Confirmar eliminación de servicio (§8.6), modal.
 * Borrado lógico (is_deleted): el servicio deja de aparecer en las listas.
 */
export default function ServiceDeleteModal() {
  return (
    <DeleteRecordModal
      title="¿Eliminar servicio?"
      message="El servicio se quitará de la lista. Los turnos ya registrados lo conservan."
      listHref="/(app)/services"
      onDelete={deleteService}
    />
  );
}
