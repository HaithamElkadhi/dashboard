import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../contexts/AuthContext.jsx';
import {
  ChevronDownIcon, EyeIcon, FileCheckIcon, FileTextIcon, FolderIcon, ListChecksIcon, PencilIcon,
  PhoneIcon, StarIcon, TrashIcon, UserIcon, WalletIcon, WhatsAppIcon,
} from '../icons.jsx';

// Every student gets the same actions, whatever their status or the open tab.
// `key` is the handler name in the `actions` prop.
const GROUPS = [
  [
    { key: 'onFiche', label: 'Fiche client', icon: UserIcon, tone: 'text-navy' },
    { key: 'onEdit', label: 'Modifier', icon: PencilIcon, tone: 'text-sky-700', readOnly: { label: 'Détails', icon: EyeIcon } },
    { key: 'onContact', label: 'Ajouter un contact', icon: PhoneIcon, tone: 'text-teal-700' },
    { key: 'onWhatsApp', label: 'WhatsApp', icon: WhatsAppIcon, tone: 'text-green-700' },
  ],
  [
    { key: 'onProposal', label: 'Proposal', icon: FileTextIcon, tone: 'text-indigo-700' },
    { key: 'onFavorites', label: 'Formations favorites', icon: StarIcon, tone: 'text-amber-600' },
    { key: 'onCandidature', label: 'Candidature', icon: FileCheckIcon, tone: 'text-violet-700' },
    { key: 'onPreparation', label: 'Préparation', icon: ListChecksIcon, tone: 'text-sky-700' },
    { key: 'dossier', label: 'Dossier', icon: FolderIcon, tone: 'text-amber-700', href: (p) => `/operations/documents?studentId=${encodeURIComponent(p.id)}` },
    { key: 'onBourse', label: 'Bourse', icon: WalletIcon, tone: 'text-emerald-700' },
  ],
  [{ key: 'onDelete', label: 'Supprimer', icon: TrashIcon, tone: 'text-red-700', danger: true }],
];

const GAP = 6;
const MARGIN = 8;

const itemClass =
  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium outline-none transition hover:bg-canvas focus:bg-canvas disabled:cursor-not-allowed disabled:opacity-50';

export default function StudentActionsMenu({ prospect, actions }) {
  const { readOnly } = useAuth();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const close = (refocus = true) => {
    setOpen(false);
    setPosition(null);
    if (refocus) triggerRef.current?.focus({ preventScroll: true });
  };

  // Rendered in <body>: the table scrolls sideways and would clip the menu.
  // Opens upwards when there is more room above the button.
  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current.getBoundingClientRect();
    const { offsetWidth: width, scrollHeight: height } = menuRef.current;
    const below = window.innerHeight - trigger.bottom - GAP - MARGIN;
    const above = trigger.top - GAP - MARGIN;
    const up = height > below && above > below;
    const maxHeight = Math.max(up ? above : below, 0);
    setPosition({
      top: up ? trigger.top - GAP - Math.min(height + 2, maxHeight) : trigger.bottom + GAP,
      left: Math.max(MARGIN, Math.min(trigger.right - width, window.innerWidth - width - MARGIN)),
      maxHeight,
    });
  }, [open]);

  const placed = position !== null;
  useEffect(() => {
    if (placed) menuRef.current?.querySelector('[role="menuitem"]:not(:disabled)')?.focus({ preventScroll: true });
  }, [placed]);

  useEffect(() => {
    if (!open) return undefined;
    const outside = (event) => {
      if (!menuRef.current?.contains(event.target) && !triggerRef.current?.contains(event.target)) close(false);
    };
    const onResize = () => close(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('scroll', outside, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('scroll', outside, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const onKeyDown = (event) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      close();
      return;
    }
    const items = [...menuRef.current.querySelectorAll('[role="menuitem"]:not(:disabled)')];
    const index = items.indexOf(document.activeElement);
    const next = {
      ArrowDown: (index + 1) % items.length,
      ArrowUp: (index <= 0 ? items.length : index) - 1,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items[next]?.focus();
  };

  const renderItem = (item) => {
    const { label, icon: Icon } = readOnly && item.readOnly ? item.readOnly : item;
    const content = (
      <>
        <Icon size={16} className={`shrink-0 ${item.tone}`} />
        <span className="flex-1">{label}</span>
      </>
    );
    const className = `${itemClass} ${item.danger ? 'text-red-700' : 'text-text-strong'}`;
    if (item.href) {
      return (
        <a key={item.key} role="menuitem" tabIndex={-1} href={item.href(prospect)} target="_blank" rel="noopener noreferrer"
          onClick={() => close()} className={className}>
          {content}
        </a>
      );
    }
    return (
      <button key={item.key} role="menuitem" tabIndex={-1} type="button"
        data-write={item.danger ? '' : undefined}
        onClick={() => {
          // Focus returns to the trigger first, so the dialog gives it back there on close.
          close();
          actions[item.key]?.(prospect);
        }}
        className={className}>
        {content}
      </button>
    );
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Actions pour ${prospect.fullName || 'cet étudiant'}`}
        onClick={() => (open ? close() : setOpen(true))}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-surface px-3 text-sm font-medium text-text-strong transition hover:border-border-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
      >
        Actions
        <ChevronDownIcon size={14} className={`text-text-muted transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Actions pour ${prospect.fullName || 'cet étudiant'}`}
          onKeyDown={onKeyDown}
          style={position || { top: 0, left: 0, visibility: 'hidden' }}
          className="fixed z-50 w-60 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-surface shadow-xl scroll-thin"
        >
          {GROUPS.map((group) => (
            <div key={group[0].key} role="group" className="p-1.5">{group.map(renderItem)}</div>
          ))}
        </div>,
        document.body
      )}
    </>
  );
}
