import { useRef, useState } from 'react';
import { DOCUMENT_FOLDERS, thumbnailOf } from '../../lib/documentFolders.js';
import { fileKind, formatSize } from '../../lib/information.js';
import { ChevronRightIcon, DownloadIcon, PlusIcon } from '../icons.jsx';

const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand';
const hasFiles = event => [...(event.dataTransfer?.types || [])].includes('Files');

/** Lets files of the computer be dropped on an area. */
function useDrop(onFiles) {
  const [over, setOver] = useState(false), depth = useRef(0);
  if (!onFiles) return [false, {}];
  const stop = event => { if (!hasFiles(event)) return false; event.preventDefault(); event.stopPropagation(); return true; };
  return [over, {
    onDragEnter: event => { if (stop(event)) { depth.current += 1; setOver(true); } },
    onDragOver: event => { stop(event); },
    onDragLeave: event => { if (stop(event)) { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); } },
    onDrop: event => { if (stop(event)) { depth.current = 0; setOver(false); onFiles([...event.dataTransfer.files]); } },
  }];
}

function FolderArt({ full }) {
  return <svg viewBox="0 0 96 76" className="h-20 w-24" aria-hidden="true">
    <path d="M6 14a6 6 0 0 1 6-6h22l8 9h42a6 6 0 0 1 6 6v41a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6z" fill="#3FA9D6" />
    {full && <><rect x="20" y="16" width="54" height="40" rx="3" fill="#fff" stroke="#D9E3EC" /><path d="M27 23h34M27 28h24" stroke="#C3D0DB" strokeWidth="2" strokeLinecap="round" /></>}
    <path d="M6 34a4 4 0 0 1 4-4h76a4 4 0 0 1 4 4v30a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6z" fill="#66C6EE" />
  </svg>;
}

function FolderTile({ label, count, missing, disabled, onOpen, onFiles }) {
  const [over, drop] = useDrop(onFiles);
  return <li {...drop}>
    <button type="button" disabled={disabled} onClick={onOpen}
      className={`flex w-full flex-col items-center gap-2 rounded-2xl border-2 px-4 py-6 text-center transition ${focus} disabled:opacity-60 ${over ? 'border-brand bg-[#E4F4FC]' : 'border-transparent hover:bg-canvas'}`}>
      <FolderArt full={count > 0} />
      <span className="font-semibold text-text-strong">{label}</span>
      <span className="text-sm text-text-muted">{over ? 'Déposer ici' : [count && `${count} fichier${count > 1 ? 's' : ''}`, missing && `${missing} manquant${missing > 1 ? 's' : ''}`].filter(Boolean).join(' · ') || 'Vide'}</span>
    </button>
  </li>;
}
export function FolderGrid({ documents, disabled, onOpen, onFiles }) {
  return <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">{Object.entries(DOCUMENT_FOLDERS).map(([key, label]) => <FolderTile key={key} label={label} disabled={disabled}
    count={documents.filter(doc => doc.source === key && doc.files.length).length} missing={documents.filter(doc => doc.source === key && !doc.files.length).length} onOpen={() => onOpen(key)} onFiles={onFiles && (files => onFiles(key, files))} />)}</ul>;
}

/** Where we are: student > folder. Each step goes back there. */
export function Breadcrumb({ student, folder, disabled, onRoot }) {
  return <nav aria-label="Emplacement" className="min-w-0"><ol className="flex min-w-0 flex-wrap items-center gap-1 text-base">
    <li className="min-w-0">{folder ? <button type="button" disabled={disabled} onClick={onRoot} className={`min-h-11 max-w-full truncate rounded-lg px-2 text-brand hover:bg-canvas hover:underline ${focus}`}>{student}</button> : <span aria-current="page" className="px-2 font-semibold text-text-strong">{student}</span>}</li>
    {folder && <><li aria-hidden="true"><ChevronRightIcon size={16} className="text-text-muted" /></li><li aria-current="page" className="px-2 font-semibold text-text-strong">{DOCUMENT_FOLDERS[folder]}</li></>}
  </ol></nav>;
}

/** The first page of the file when there is one, else a sheet with its type. */
function FilePicture({ doc, small }) {
  const file = doc.files[0], kind = fileKind(file?.filename), picture = thumbnailOf(file);
  const [broken, setBroken] = useState(false);
  const box = small ? 'h-11 w-11 rounded-md' : 'h-32 w-full rounded-lg';
  if (picture && !broken) return <span className={`relative block shrink-0 overflow-hidden border border-border bg-canvas ${box}`}>
    <img src={picture} alt="" loading="lazy" className="h-full w-full object-cover object-top" onError={() => setBroken(true)} />
    {!small && kind && <span className="absolute bottom-1.5 left-1.5 rounded px-1.5 py-0.5 text-[11px] font-bold text-white" style={{ backgroundColor: kind.color }}>{kind.badge}</span>}
  </span>;
  return <span className={`flex shrink-0 items-center justify-center border ${file ? 'border-border bg-canvas' : 'border-dashed border-border-strong bg-surface'} ${box}`}>
    <span className={`rounded font-bold text-white ${small ? 'px-1 py-0.5 text-[10px]' : 'px-2.5 py-1 text-sm'}`} style={{ backgroundColor: file ? kind?.color || '#475569' : '#8397A9' }}>{file ? kind?.badge || '···' : '?'}</span>
  </span>;
}

function FileItem({ doc, view, selected, disabled, showFolder, onOpen, onSelect, onDownload, onDeposit }) {
  const file = doc.files[0], ready = !!file?.url, grid = view === 'grid';
  const details = [showFolder && DOCUMENT_FOLDERS[doc.source], file ? fileKind(file.filename)?.label : 'Manquant', file?.size ? formatSize(file.size) : ''].filter(Boolean).join(' · ');
  const check = ready && <input type="checkbox" aria-label={`Sélectionner ${doc.name}`} checked={selected} disabled={disabled} onChange={event => onSelect(event.target.checked)} className="h-5 w-5 cursor-pointer accent-navy" />;
  const action = ready ? file.url.startsWith('https://') && <button type="button" disabled={disabled} title="Télécharger" aria-label={`Télécharger ${doc.name}`} onClick={() => onDownload(file)} className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-text-muted transition hover:bg-canvas hover:text-text-strong disabled:opacity-50 ${focus}`}><DownloadIcon size={18} /></button>
    : onDeposit && <button type="button" data-write="" disabled={disabled} onClick={() => onDeposit(doc)} aria-label={`Déposer le fichier de ${doc.name}`} className={`min-h-11 shrink-0 rounded-lg px-2 text-sm font-medium text-brand hover:underline disabled:opacity-50 ${focus}`}>Déposer</button>;
  if (!grid) return <li className={`flex items-center gap-3 px-3 py-1.5 transition ${selected ? 'bg-[#E4F4FC]' : 'hover:bg-canvas/60'}`}>
    <span className="flex w-5 shrink-0 justify-center">{check}</span>
    <button type="button" disabled={disabled} onClick={onOpen} className={`flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg text-left ${focus}`}>
      <FilePicture doc={doc} small /><span className="min-w-0"><span className="block break-words text-sm font-medium text-text-strong">{doc.name}</span><span className="block text-xs text-text-muted">{details}</span></span>
    </button>{action}
  </li>;
  return <li className={`relative flex flex-col rounded-xl border-2 p-2 transition ${selected ? 'border-brand bg-[#E4F4FC]' : 'border-transparent hover:bg-canvas'}`}>
    {check && <span className="absolute right-3 top-3 z-10 flex rounded bg-white p-1 shadow">{check}</span>}
    <button type="button" disabled={disabled} onClick={onOpen} className={`flex min-w-0 flex-1 flex-col gap-2 rounded-lg text-left ${focus}`}>
      <FilePicture doc={doc} /><span className="line-clamp-2 w-full break-words text-sm font-medium text-text-strong" title={doc.name}>{doc.name}</span>
    </button>
    <span className="flex min-h-11 items-center justify-between gap-1"><span className="text-xs text-text-muted">{details}</span>{action}</span>
  </li>;
}

export function FileList({ documents, view, selected, disabled, showFolder, onOpen, onSelect, onDownload, onDeposit }) {
  return <ul className={view === 'grid' ? 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5' : 'divide-y divide-border overflow-hidden rounded-xl border border-border'}>
    {documents.map(doc => <FileItem key={doc.key} doc={doc} view={view} disabled={disabled} showFolder={showFolder} selected={selected.includes(doc.key)} onOpen={() => onOpen(doc)} onSelect={on => onSelect(doc.key, on)} onDownload={onDownload} onDeposit={onDeposit} />)}
  </ul>;
}

/** The open folder: files can be dropped anywhere in it. */
export function DropArea({ label, onFiles, children }) {
  const [over, drop] = useDrop(onFiles);
  return <div {...drop} className="relative min-h-64">
    {children}
    {over && <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-xl border-2 border-dashed border-brand bg-white/90"><p className="flex items-center gap-2 text-base font-semibold text-brand"><PlusIcon size={18} />Déposer dans {label}</p></div>}
  </div>;
}
