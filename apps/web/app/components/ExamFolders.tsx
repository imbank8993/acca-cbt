'use client';

/**
 * Folder ujian biasa — hanya untuk mengelompokkan ujian (mis. "Placement Test").
 *
 * Berbeda dengan folder ASAS/ASAT/AM: tidak ada jadwal, ruang, atau berita
 * acara. Ujian di dalamnya tetap ujian biasa. Folder bersifat pribadi kecuali
 * pembuatnya menandainya publik (aturan sama dengan folder bank soal).
 * Dipakai bersama oleh halaman Ujian Admin, Guru, dan Proktor.
 */

import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ClipboardCheck, Edit3, Folder, FolderInput, FolderOpen, Globe, Lock, Trash2, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal, ModalBody, ModalField, ModalFooter } from '@/app/components/ui/modal';
import { confirmDialog, showError } from '@/lib/confirm-dialog';
import {
    createExamFolder, deleteExamFolder, listExamFolders, moveExamToFolder, updateExamFolder,
    type ExamFolder, type OrganizationExam,
} from '@/lib/api/proctor';

export function useExamFolders() {
    const [folders, setFolders] = useState<ExamFolder[]>([]);
    const reload = useCallback(async () => setFolders(await listExamFolders()), []);
    useEffect(() => {
        let alive = true;
        void listExamFolders().then(list => { if (alive) setFolders(list); });
        return () => { alive = false; };
    }, []);
    return { folders, reload };
}

/** Ujian ASAS/ASAT/AM sudah berada di folder jadwalnya dan tidak masuk folder biasa. */
export function canUseExamFolder(exam: OrganizationExam): boolean {
    return !['pas', 'pat', 'pts', 'pkn', 'am'].includes(exam.exam_type || '');
}

export async function confirmDeleteExamFolder(folder: ExamFolder, onDeleted: () => void | Promise<void>) {
    const ok = await confirmDialog({
        title: 'Hapus folder?',
        text: `Folder "${folder.name}" akan dihapus. Ujian tidak ikut terhapus.`,
        confirmText: 'Ya, Hapus Folder', cancelText: 'Batal', variant: 'danger',
    });
    if (!ok) return;
    const res = await deleteExamFolder(folder.id);
    if (!res.success) return showError(res.error, 'Folder Belum Dihapus');
    await onDeleted();
}

const visibilityLabel = (folder: ExamFolder) => folder.is_public ? 'Terlihat semua staf' : 'Pribadi';

/**
 * Kartu folder pada tampilan utama halaman Ujian. Tata letaknya sama dengan
 * kartu folder ASAS/AM (lebar penuh, tombol "Buka Folder" di kanan); warnanya
 * kuning agar kedua jenis folder tetap mudah dibedakan.
 */
export function ExamFolderCards({ folders, onOpen, onEdit, onChanged }: {
    folders: ExamFolder[];
    onOpen: (folder: ExamFolder) => void;
    onEdit: (folder: ExamFolder) => void;
    onChanged: () => void | Promise<void>;
}) {
    if (!folders.length) return null;
    return <section aria-label="Folder ujian" className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1">
        {folders.map(folder => {
            const count = folder.examCount ?? 0;
            return <div key={folder.id} onClick={() => onOpen(folder)}
                className="cursor-pointer overflow-hidden rounded-xl border border-amber-200 bg-white transition-all hover:border-amber-400 hover:shadow-lg">
                <div className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
                    <div className="flex min-w-0 flex-1 items-start gap-3.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-600 sm:h-12 sm:w-12">
                            <Folder size={20} aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="mb-1 flex flex-wrap items-center gap-2">
                                <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-700">Folder Ujian</span>
                                <span className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600" title={visibilityLabel(folder)}>
                                    {folder.is_public ? <Globe size={10} aria-hidden="true" /> : <Lock size={10} aria-hidden="true" />}
                                    {visibilityLabel(folder)}
                                </span>
                            </div>
                            <h3 className="truncate text-sm font-bold leading-tight text-slate-800 sm:text-base" title={folder.name}>{folder.name}</h3>
                            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                                <span className="flex items-center gap-1.5 rounded-lg border border-amber-100 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">
                                    <ClipboardCheck size={12} className="text-amber-600" aria-hidden="true" /> {count} Ujian
                                </span>
                                {!folder.isOwner && folder.creator_name && <span className="flex min-w-0 items-center gap-1.5 text-slate-500" title={'Dibuat oleh ' + folder.creator_name}>
                                    <User size={12} className="shrink-0 text-slate-400" aria-hidden="true" />
                                    <span className="truncate">{folder.creator_name}</span>
                                </span>}
                            </div>
                        </div>
                    </div>
                    <div className="exam-folder-actions flex shrink-0 items-center gap-1.5" onClick={event => event.stopPropagation()}>
                        <button type="button" onClick={() => onOpen(folder)}
                            className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#3083FF] px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-[#3083FF]/20 transition-all hover:bg-[#2563EB]">
                            <FolderOpen size={14} aria-hidden="true" /> Buka Folder
                        </button>
                        {folder.canManage && <>
                            <button type="button" onClick={() => onEdit(folder)} title="Ubah folder" aria-label={`Ubah folder ${folder.name}`}
                                className="flex cursor-pointer items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-500 transition-all hover:bg-blue-50 hover:text-[#3083FF]">
                                <Edit3 size={15} />
                            </button>
                            <button type="button" disabled={!folder.canDelete} onClick={() => void confirmDeleteExamFolder(folder, onChanged)}
                                title={folder.canDelete ? 'Hapus folder' : 'Keluarkan semua ujian sebelum menghapus folder'} aria-label={`Hapus folder ${folder.name}`}
                                className="flex cursor-pointer items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-400 transition-all hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400">
                                <Trash2 size={14} />
                            </button>
                        </>}
                    </div>
                </div>
            </div>;
        })}
    </section>;
}

/** Kepala tampilan saat sebuah folder dibuka. */
export function ExamFolderHeader({ folder, examCount, onBack, onEdit }: {
    folder: ExamFolder;
    examCount: number;
    onBack: () => void;
    onEdit: () => void;
}) {
    return <div className="mb-4 flex min-w-0 flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2.5">
        <button type="button" onClick={onBack} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#3083FF]/40 hover:text-[#3083FF]">
            <ArrowLeft size={14} aria-hidden="true" />Semua ujian
        </button>
        <span className="flex min-w-0 flex-1 items-center gap-2">
            <FolderOpen size={18} className="shrink-0 text-amber-600" aria-hidden="true" />
            <span className="truncate text-sm font-bold text-slate-800" title={folder.name}>{folder.name}</span>
            <span className="shrink-0 text-xs text-slate-500">{examCount} ujian · {visibilityLabel(folder)}</span>
        </span>
        {folder.canManage && <Button type="button" size="sm" variant="outline" leftIcon={<Edit3 size={14} />} onClick={onEdit}>Ubah folder</Button>}
    </div>;
}

/** Buat atau ubah folder (nama dan status publik). */
export function ExamFolderDialog({ open, folder, onClose, onSaved }: {
    open: boolean;
    /** Kosong = buat folder baru. */
    folder?: ExamFolder | null;
    onClose: () => void;
    onSaved: (id: string) => void | Promise<void>;
}) {
    const [name, setName] = useState('');
    const [isPublic, setIsPublic] = useState(false);
    const [saving, setSaving] = useState(false);
    useEffect(() => {
        if (!open) return;
        const timer = window.setTimeout(() => { setName(folder?.name || ''); setIsPublic(folder?.is_public === true); }, 0);
        return () => window.clearTimeout(timer);
    }, [open, folder]);

    const save = async () => {
        const trimmed = name.trim();
        if (!trimmed) return showError('Isi nama folder.', 'Periksa Kembali');
        setSaving(true);
        try {
            const res = folder ? await updateExamFolder(folder.id, trimmed, isPublic) : await createExamFolder(trimmed, isPublic);
            if (!res.success) return showError(res.error, 'Folder Belum Disimpan');
            onClose();
            await onSaved(res.id);
        } finally {
            setSaving(false);
        }
    };

    return <Modal open={open} onClose={() => { if (!saving) onClose(); }} size="sm" title={folder ? 'Ubah Folder Ujian' : 'Folder Ujian Baru'}
        icon={<Folder size={18} />}>
        <ModalBody>
            <form id="exam-folder-form" onSubmit={event => { event.preventDefault(); void save(); }} className="flex flex-col gap-4">
                <ModalField label="Nama folder" required hint="Contoh: Placement Test, Remedial Matematika.">
                    <input autoFocus value={name} onChange={event => setName(event.target.value)} maxLength={120}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#3083FF] focus:ring-2 focus:ring-[#3083FF]/20" />
                </ModalField>
                <label className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-700">
                    <input type="checkbox" checked={isPublic} onChange={event => setIsPublic(event.target.checked)} className="mt-0.5 h-4 w-4 accent-[#3083FF]" />
                    <span>Tampilkan untuk semua staf
                        <small className="block text-xs text-slate-500">Tanpa centang, folder hanya terlihat oleh Anda dan Admin. Folder hanya mengelompokkan; hak atas tiap ujian tidak berubah.</small>
                    </span>
                </label>
            </form>
        </ModalBody>
        <ModalFooter>
            <Button type="button" variant="cancel" onClick={onClose} disabled={saving}>Batal</Button>
            <Button type="submit" form="exam-folder-form" variant="primary" isLoading={saving}>{folder ? 'Simpan' : 'Buat Folder'}</Button>
        </ModalFooter>
    </Modal>;
}

/** Pindahkan satu ujian ke folder, atau keluarkan dari folder. */
export function MoveExamFolderDialog({ exam, folders, onClose, onMoved, onCreateFolder }: {
    exam: OrganizationExam | null;
    folders: ExamFolder[];
    onClose: () => void;
    onMoved: () => void | Promise<void>;
    onCreateFolder: () => void;
}) {
    const [target, setTarget] = useState('');
    const [saving, setSaving] = useState(false);
    useEffect(() => {
        if (!exam) return;
        const timer = window.setTimeout(() => setTarget(exam.exam_folder_id || ''), 0);
        return () => window.clearTimeout(timer);
    }, [exam]);
    if (!exam) return null;
    const current = exam.exam_folder_id || '';

    const save = async () => {
        if (target === current) return onClose();
        setSaving(true);
        try {
            const res = await moveExamToFolder(exam.id, target || null);
            if (!res.success) return showError(res.error, 'Ujian Belum Dipindahkan');
            onClose();
            await onMoved();
        } finally {
            setSaving(false);
        }
    };

    return <Modal open onClose={() => { if (!saving) onClose(); }} size="sm" title="Pindahkan ke Folder" icon={<FolderInput size={18} />}>
        <ModalBody>
            <p className="mb-3 break-words text-sm text-slate-500">{exam.title}</p>
            <div role="radiogroup" aria-label="Folder tujuan" className="flex max-h-72 flex-col gap-1.5 overflow-y-auto">
                {[{ id: '', name: 'Tanpa folder' }, ...folders].map(folder => <label key={folder.id || 'none'}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors ${target === folder.id ? 'border-[#3083FF] bg-[#3083FF]/5 font-semibold text-slate-800' : 'border-slate-200 text-slate-600 hover:border-[#3083FF]/40'}`}>
                    <input type="radio" name="exam-folder-target" className="accent-[#3083FF]" checked={target === folder.id} onChange={() => setTarget(folder.id)} />
                    {folder.id ? <Folder size={15} className="shrink-0 text-amber-600" aria-hidden="true" /> : <FolderOpen size={15} className="shrink-0 text-slate-400" aria-hidden="true" />}
                    <span className="min-w-0 truncate">{folder.name}</span>
                    {folder.id === current && <span className="ml-auto shrink-0 text-[11px] font-normal text-slate-400">saat ini</span>}
                </label>)}
            </div>
            <button type="button" onClick={() => { onClose(); onCreateFolder(); }} className="mt-3 text-xs font-semibold text-[#3083FF] hover:underline">
                + Buat folder baru
            </button>
        </ModalBody>
        <ModalFooter>
            <Button type="button" variant="cancel" onClick={onClose} disabled={saving}>Batal</Button>
            <Button type="button" variant="primary" isLoading={saving} onClick={() => void save()}>Pindahkan</Button>
        </ModalFooter>
    </Modal>;
}
