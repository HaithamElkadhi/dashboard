import Modal from '../Modal.jsx';
import PreparationTimeline from './PreparationTimeline.jsx';

export default function PreparationModal({ prospect, onClose }) {
  return (
    <Modal title="Préparation du dossier" subtitle={prospect.fullName} size="lg" onClose={onClose}>
      <PreparationTimeline prospect={prospect} />
    </Modal>
  );
}
