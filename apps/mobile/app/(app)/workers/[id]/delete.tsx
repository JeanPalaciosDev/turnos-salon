import { DeleteRecordModal } from '../../../../src/components/modals';
import { deleteWorker } from '../../../../src/workers/workerRepository';

/** Confirmar eliminación de trabajador, modal. Borrado lógico (is_deleted); conserva historial. */
export default function WorkerDeleteModal() {
  return (
    <DeleteRecordModal
      title="¿Eliminar trabajador?"
      message="El trabajador se quitará de la lista. Su historial de turnos y comisiones se conserva."
      listHref="/(app)/workers"
      onDelete={deleteWorker}
    />
  );
}
