import { useRef } from 'react';
import Modal from '../Modal.jsx';
import ApplicationsWorkspace from './ApplicationsWorkspace.jsx';

export default function ApplicationsModal({ prospect, onClose, onCount }) {
  const dirty = useRef(false);
  const close = () => { if (!dirty.current || window.confirm('Fermer sans enregistrer cette saisie ?')) onClose(); };
  return <Modal size="xl" title="Candidatures" subtitle={prospect.fullName} onClose={close}>
    <ApplicationsWorkspace studentId={prospect.id} onDirty={value => { dirty.current = value; }} onCount={onCount} />
  </Modal>;
}
