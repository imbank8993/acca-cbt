import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '@acca-cbt/shared';
import { AuthorizationService } from '../auth/authorization.service';
import { CbtRolesService } from '../auth/cbt-roles.service';
import { isSemesterAssessmentExam } from '../common/exam-types';
import { insertIdempotently } from '../common/idempotent-create';
import { DbService } from '../prisma/prisma-db-adapter';

export interface ExamFolderRow {
    id: string;
    organization_id: string;
    created_by: string | null;
    name: string;
    is_public: boolean | null;
    created_at?: string;
    updated_at?: string;
}

/** Tabel belum ada: migrasi 20261130_01_exam_folders.sql belum diterapkan. */
const UNDEFINED_TABLE = '42P01';
const UNDEFINED_COLUMN = '42703';
const NOT_READY = 'Folder ujian belum aktif: migrasi database 20261130_01_exam_folders belum diterapkan.';

/**
 * Folder ujian biasa — hanya pengelompokan, tanpa jadwal/ruang seperti ASAS/AM.
 *
 * Aturan aksesnya sama dengan folder bank soal: pribadi secara bawaan (pembuat
 * dan Admin), dapat ditandai publik agar terlihat staf lain. Mengubah dan
 * menghapus hanya oleh pembuat atau Admin; folder hanya dapat dihapus bila
 * kosong. Folder pribadi orang lain dilaporkan "tidak ditemukan" agar
 * keberadaannya tidak bocor.
 */
@Injectable()
export class ExamFoldersService {
    private readonly logger = new Logger(ExamFoldersService.name);

    constructor(
        private readonly db: DbService,
        private readonly authz: AuthorizationService,
        private readonly roles: CbtRolesService,
    ) {}

    async list(user: AuthUser, organizationId: string) {
        await this.authz.assertOrgStaff(user, organizationId);
        const admin = await this.isOrgAdmin(user, organizationId);

        const { data, error } = await this.db.from('cbt_exam_folders')
            .select('id, organization_id, created_by, name, is_public, created_at, updated_at')
            .eq('organization_id', organizationId)
            .order('name', { ascending: true });
        if (error) {
            if (error.code === UNDEFINED_TABLE) return [];
            this.logger.error(`Gagal membaca folder ujian: ${error.message}`);
            throw new BadRequestException('Folder ujian belum dapat dibaca.');
        }

        const folders = ((data as ExamFolderRow[]) || []).filter(folder => canSeeExamFolder(folder, user, admin));
        const counts = new Map<string, number>();
        if (folders.length) {
            // Semua ujian dihitung, termasuk yang tidak terlihat pemanggil:
            // hanya folder yang benar-benar kosong boleh dihapus.
            const { data: exams, error: examsError } = await this.db.from('cbt_exams')
                .select('exam_folder_id').in('exam_folder_id', folders.map(folder => folder.id));
            if (examsError) throw new BadRequestException('Isi folder ujian belum dapat diperiksa.');
            for (const exam of (exams as Array<{ exam_folder_id: string }>) || []) {
                counts.set(exam.exam_folder_id, (counts.get(exam.exam_folder_id) || 0) + 1);
            }
        }
        const creatorNames = await this.creatorNames(folders.map(folder => folder.created_by).filter((id): id is string => !!id));

        return folders.map(folder => {
            const isOwner = !!folder.created_by && folder.created_by === user.id;
            const canManage = isOwner || admin;
            return {
                ...folder,
                is_public: folder.is_public === true,
                isOwner,
                canManage,
                examCount: counts.get(folder.id) || 0,
                canDelete: canManage && !counts.get(folder.id),
                creator_name: folder.created_by ? creatorNames.get(folder.created_by) ?? 'Tidak diketahui' : null,
            };
        });
    }

    async create(user: AuthUser, organizationId: string, name: string, clientRequestId: string, isPublic = false) {
        await this.authz.assertOrgStaff(user, organizationId);
        const trimmed = this.normalizeName(name);
        const data = await insertIdempotently<{ id: string }>(this.db, {
            table: 'cbt_exam_folders', organizationId, clientRequestId,
            fingerprint: { name: trimmed, isPublic: isPublic === true },
            select: 'id',
            payload: { organization_id: organizationId, created_by: user.id, name: trimmed, is_public: isPublic === true },
            mapError: error => this.describeError(error),
        });
        return { id: data.id };
    }

    async update(user: AuthUser, folderId: string, input: { name: string; isPublic?: boolean }) {
        await this.assertOwner(user, folderId, 'write');
        const payload: Record<string, unknown> = { name: this.normalizeName(input.name), updated_at: new Date().toISOString() };
        if (input.isPublic !== undefined) payload.is_public = input.isPublic === true;
        const { error } = await this.db.from('cbt_exam_folders').update(payload).eq('id', folderId);
        if (error) throw this.describeError(error);
        return { id: folderId };
    }

    async remove(user: AuthUser, folderId: string) {
        await this.db.transaction(async tx => {
            // Kunci baris folder sebelum memeriksa isinya agar pemindahan ujian
            // yang berjalan bersamaan tidak lolos dari pemeriksaan "kosong".
            await tx.raw('SELECT id FROM public.cbt_exam_folders WHERE id = $1::uuid FOR UPDATE', folderId);
            await this.assertOwner(user, folderId, 'delete', tx);
            const { data: exams, error: examsError } = await tx.from('cbt_exams').select('id').eq('exam_folder_id', folderId).limit(1);
            if (examsError) throw new BadRequestException('Isi folder ujian belum dapat diperiksa.');
            if ((exams as unknown[] | null)?.length) {
                throw new BadRequestException('Folder masih berisi ujian. Keluarkan semua ujian dari folder sebelum menghapusnya.');
            }
            const { error } = await tx.from('cbt_exam_folders').delete().eq('id', folderId);
            if (error) throw new BadRequestException('Folder ujian belum dapat dihapus.');
        });
        return { id: folderId };
    }

    /** Masukkan ujian ke folder (atau keluarkan dengan `folderId` null). */
    async moveExam(user: AuthUser, examId: string, folderId: string | null) {
        await this.authz.assertExamStaff(user, examId);
        const { data: exam, error } = await this.db.from('cbt_exams')
            .select('id, organization_id, exam_type').eq('id', examId).maybeSingle();
        if (error) throw new BadRequestException('Ujian belum dapat dibaca.');
        if (!exam) throw new NotFoundException('Ujian tidak ditemukan.');
        const row = exam as { id: string; organization_id: string; exam_type: string | null };
        if (isSemesterAssessmentExam(row)) {
            throw new BadRequestException('Ujian ASAS/ASAT/AM sudah berada di folder jadwalnya dan tidak dapat dipindahkan.');
        }
        await this.assertUsable(user, folderId, row.organization_id);
        const { error: updateError } = await this.db.from('cbt_exams').update({ exam_folder_id: folderId }).eq('id', examId);
        if (updateError) {
            if (updateError.code === UNDEFINED_COLUMN) throw new BadRequestException(NOT_READY);
            throw new BadRequestException('Ujian belum dapat dipindahkan ke folder.');
        }
        return { id: examId, folderId };
    }

    /** Ujian hanya boleh masuk folder satu sekolah yang terlihat oleh pemanggil. */
    async assertUsable(user: AuthUser, folderId: string | null | undefined, organizationId: string) {
        if (!folderId) return;
        const { data, error } = await this.db.from('cbt_exam_folders')
            .select('id, organization_id, created_by, is_public')
            .eq('id', folderId).eq('organization_id', organizationId).maybeSingle();
        if (error?.code === UNDEFINED_TABLE) throw new BadRequestException(NOT_READY);
        if (error || !data) throw new BadRequestException('Folder ujian tidak ditemukan di sekolah ini.');
        const admin = await this.isOrgAdmin(user, organizationId);
        if (!canSeeExamFolder(data as ExamFolderRow, user, admin)) {
            throw new BadRequestException('Folder ujian tidak ditemukan atau bersifat pribadi.');
        }
    }

    /**
     * Nama folder untuk daftar ujian, hanya folder yang boleh dilihat pemanggil.
     * Gagal membaca (mis. migrasi belum diterapkan) tidak boleh menggagalkan daftar ujian.
     */
    async visibleNames(user: AuthUser, organizationId: string, folderIds: string[]): Promise<Map<string, string>> {
        const names = new Map<string, string>();
        const ids = [...new Set(folderIds.filter(Boolean))];
        if (!ids.length) return names;
        const { data, error } = await this.db.from('cbt_exam_folders')
            .select('id, organization_id, created_by, name, is_public')
            .eq('organization_id', organizationId).in('id', ids);
        if (error) {
            this.logger.warn(`Nama folder ujian tidak dapat dibaca: ${error.message}`);
            return names;
        }
        const admin = await this.isOrgAdmin(user, organizationId);
        for (const folder of (data as ExamFolderRow[]) || []) {
            if (canSeeExamFolder(folder, user, admin)) names.set(folder.id, folder.name);
        }
        return names;
    }

    private async assertOwner(user: AuthUser, folderId: string, operation: 'write' | 'delete', db: Pick<DbService, 'from'> = this.db) {
        const { data, error } = await db.from('cbt_exam_folders')
            .select('id, organization_id, created_by, is_public').eq('id', folderId).maybeSingle();
        if (error?.code === UNDEFINED_TABLE) throw new BadRequestException(NOT_READY);
        if (error) throw new BadRequestException('Folder ujian belum dapat dibaca.');
        if (!data) throw new NotFoundException('Folder ujian tidak ditemukan.');
        const folder = data as ExamFolderRow;
        await this.authz.assertOrgStaff(user, folder.organization_id);
        const admin = await this.isOrgAdmin(user, folder.organization_id);
        if (admin || (!!folder.created_by && folder.created_by === user.id)) return;
        if (!canSeeExamFolder(folder, user, admin)) throw new NotFoundException('Folder ujian tidak ditemukan.');
        throw new ForbiddenException(operation === 'delete'
            ? 'Folder hanya dapat dihapus oleh pembuatnya atau Admin.'
            : 'Folder hanya dapat diubah oleh pembuatnya atau Admin.');
    }

    private normalizeName(name: string): string {
        const trimmed = (name || '').trim().replace(/\s+/g, ' ');
        if (!trimmed) throw new BadRequestException('Nama folder wajib diisi.');
        if (trimmed.length > 120) throw new BadRequestException('Nama folder maksimal 120 karakter.');
        return trimmed;
    }

    private describeError(error: { code?: string; message: string }): Error {
        if (error.code === UNDEFINED_TABLE) return new BadRequestException(NOT_READY);
        this.logger.error(`Gagal menyimpan folder ujian: ${error.message}`);
        return new BadRequestException('Folder ujian belum dapat disimpan.');
    }

    private async isOrgAdmin(user: AuthUser, organizationId: string): Promise<boolean> {
        if (user.isPlatformAdmin || user.resolved?.superadmin === true) return true;
        return this.roles.hasOrgRole(user.id, organizationId, ['Admin']);
    }

    private async creatorNames(userIds: string[]): Promise<Map<string, string>> {
        const ids = [...new Set(userIds)];
        const names = new Map<string, string>();
        if (!ids.length) return names;
        const { data } = await this.db.from('cbt_profiles').select('id, full_name').in('id', ids);
        for (const profile of (data as Array<{ id: string; full_name?: string | null }>) || []) {
            const name = profile.full_name?.trim();
            if (name && name !== 'Unknown User' && name !== 'Unknown') names.set(profile.id, name);
        }
        return names;
    }
}

export function canSeeExamFolder(folder: Pick<ExamFolderRow, 'created_by' | 'is_public'>, user: AuthUser, admin: boolean): boolean {
    return admin || folder.is_public === true || (!!folder.created_by && folder.created_by === user.id);
}
