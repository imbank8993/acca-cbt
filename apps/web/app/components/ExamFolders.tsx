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
import { ArrowLeft, Edit3, Folder, FolderInput, FolderOpen, Globe, Lock, Trash2 } from 'lucide-react';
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

/** Kartu folder pada tampilan utama halaman Ujian. */
export function ExamFolderCards({ folders, onOpen, onEdit, onChanged }: {
    folders: ExamFolder[];
    onOpen: (folder: ExamFolder) => void;
    onEdit: (folder: ExamFolder) => void;
    onChanged: () => void | Promise<void>;
}) {
    if (!folders.length) return null;
    return <section aria-label="Folder ujian" className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {folders.map(folder => {
            const count = folder.examCount ?? 0;
            return <div key={folder.id} role="button" tabIndex={0} onClick={() => onOpen(folder)}
                onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(folder); } }}
                className="group flex min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-amber-200 bg-white px-3 py-2.5 transition-all hover:border-amber-400 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3083FF]">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600">
                    <Folder size={18} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-slate-800" title={folder.name}>{folder.name}</span>
                    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
                        <span className="shrink-0">{count} ujian</span>
                        <span aria-hidden="true">·</span>
                        <span className="flex min-w-0 items-center gap-1" title={visibilityLabel(folder)}>
                            {folder.is_public ? <Globe size={11} aria-hidden="true" /> : <Lock size={11} aria-hidden="true" />}
                            <span className="truncate">{!folder.isOwner && folder.creator_name ? folder.creator_name : visibilityLabel(folder)}</span>
                        </span>
                    </span>
                </span>
                {folder.canManage && <span className="flex shrink-0 items-center gap-1" onClick={event => event.stopPropagation()}>
                    <button type="button" onClick={() => onEdit(folder)} title="Ubah folder" aria-label={`Ubah folder ${folder.name}`}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-400 transition-all hover:border-[#3083FF]/30 hover:bg-[#3083FF]/10 hover:text-[#3083FF]">
                        <Edit3 size={13} />
                    </button>
                    <button type="button" disabled={!folder.canDelete} onClick={() => void confirmDeleteExamFolder(folder, onChanged)}
                        title={folder.canDelete ? 'Hapus folder' : 'Keluarkan semua ujian sebelum menghapus folder'} aria-label={`Hapus folder ${folder.name}`}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-400 transition-all hover:border-red-200 hover:bg-red-50 hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400">
                        <Trash2 size={13} />
                    </button>
                </span>}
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
