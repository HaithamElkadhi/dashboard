import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon, ChevronDownIcon } from './icons.jsx';

const GAP = 6;
const MARGIN = 8;

const itemClass =
  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium outline-none transition hover:bg-canvas focus:bg-canvas disabled:cursor-not-allowed disabled:opacity-50';

/**
 * "Actions" button of a table row (or another `text`), opening the list of its actions.
 * `groups`: lists of { key, label, icon, tone, onSelect or href, danger, disabled, hint, current }.
 */
export default function ActionsMenu({ label: menuLabel, groups, text = 'Actions', triggerClass = 'inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-surface px-3 text-sm font-medium text-text-strong transition hover:border-border-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy' }) {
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
    const { label, icon: Icon, hint } = item;
    const content = (
      <>
        <Icon size={16} className={`shrink-0 ${item.tone}`} />
        <span className={`min-w-0 flex-1 ${item.current ? 'font-semibold' : ''}`}>
          {label}
          {hint && <span className="block text-xs font-normal text-text-muted">{hint}</span>}
        </span>
        {item.current && <CheckIcon size={16} className="shrink-0 text-brand" aria-label="Choix actuel" />}
      </>
    );
    const className = `${itemClass} ${item.danger ? 'text-red-700' : 'text-text-strong'}`;
    if (item.href) {
      return (
        <a key={item.key} role="menuitem" tabIndex={-1} href={item.href} target="_blank" rel="noopener noreferrer"
          onClick={() => close()} className={className}>
          {content}
        </a>
      );
    }
    return (
      <button key={item.key} role="menuitem" tabIndex={-1} type="button"
        data-write={item.danger ? '' : undefined}
        disabled={item.disabled}
        onClick={() => {
          // Focus returns to the trigger first, so the dialog gives it back there on close.
          close();
          item.onSelect?.();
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
        aria-label={menuLabel}
        onClick={() => (open ? close() : setOpen(true))}
        className={triggerClass}
      >
        {text}
        <ChevronDownIcon size={14} className={`text-text-muted transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={menuLabel}
          onKeyDown={onKeyDown}
          style={position || { top: 0, left: 0, visibility: 'hidden' }}
          className="fixed z-50 w-60 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-surface shadow-xl scroll-thin"
        >
          {groups.filter((group) => group.length).map((group) => (
            <div key={group[0].key} role="group" className="p-1.5">{group.map(renderItem)}</div>
          ))}
        </div>,
        document.body
      )}
    </>
  );
}
