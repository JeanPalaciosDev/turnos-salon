import { deleteClient } from '../../../../src/clients/clientRepository';
import { DeleteRecordModal } from '../../../../src/components/modals';

/** Confirmar eliminación de cliente, modal. Borrado lógico; el cliente se oculta del listado. */
export default function ClientDeleteModal() {
  return (
    <DeleteRecordModal
      title="¿Eliminar cliente?"
      message="El cliente se ocultará del listado."
      listHref="/(app)/clients"
      onDelete={deleteClient}
    />
  );
}
