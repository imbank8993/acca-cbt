const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true });
const { fixtureDb } = require('./fixture-db.cjs');
const { ExamFoldersService } = require('../src/proctor/exam-folders.service.ts');

// Folder ujian biasa: pengelompokan saja, dengan aturan akses folder bank soal.
function fixture() {
    const db = fixtureDb({
        cbt_exam_folders: [
            { id: 'mine', organization_id: 'school', created_by: 'teacher', name: 'Placement Test', is_public: false },
            { id: 'shared', organization_id: 'school', created_by: 'proctor', name: 'Remedial', is_public: true },
            { id: 'hidden', organization_id: 'school', created_by: 'proctor', name: 'Pribadi Proktor', is_public: false },
            { id: 'elsewhere', organization_id: 'other-school', created_by: 'teacher', name: 'Sekolah lain', is_public: true },
        ],
        cbt_exams: [
            { id: 'quiz', organization_id: 'school', exam_type: 'daily', exam_folder_id: 'mine' },
            { id: 'loose', organization_id: 'school', exam_type: 'daily', exam_folder_id: null },
            { id: 'asas', organization_id: 'school', exam_type: 'pas', exam_folder_id: null },
        ],
        cbt_profiles: [{ id: 'teacher', full_name: 'Bu Guru' }, { id: 'proctor', full_name: 'Pak Proktor' }],
    });
    const roles = { hasOrgRole: async (id, org, allowed) => org === 'school' && allowed.includes(id === 'admin' ? 'Admin' : id === 'proctor' ? 'Proktor' : 'Guru') };
    const authz = {
        assertOrgStaff: async (user, org) => { if (org !== 'school') throw Object.assign(new Error('bukan staf'), { getStatus: () => 403 }); },
        assertExamStaff: async () => {},
    };
    return { db, service: new ExamFoldersService(db, authz, roles) };
}

const ids = folders => folders.map(folder => folder.id).sort();

test('private exam folders are visible only to their creator and Admin; public ones to all staff', async () => {
    const { service } = fixture();
    assert.deepEqual(ids(await service.list({ id: 'teacher' }, 'school')), ['mine', 'shared']);
    assert.deepEqual(ids(await service.list({ id: 'proctor' }, 'school')), ['hidden', 'shared']);
    assert.deepEqual(ids(await service.list({ id: 'admin' }, 'school')), ['hidden', 'mine', 'shared']);
    const mine = (await service.list({ id: 'teacher' }, 'school')).find(folder => folder.id === 'mine');
    assert.equal(mine.examCount, 1);
    assert.equal(mine.canManage, true);
    assert.equal(mine.canDelete, false, 'folder yang berisi ujian tidak boleh dihapus');
    const shared = (await service.list({ id: 'teacher' }, 'school')).find(folder => folder.id === 'shared');
    assert.equal(shared.canManage, false, 'folder publik tidak memberi hak mengubah');
});

test('only the creator or Admin may rename a folder; another private folder reads as not found', async () => {
    const { db, service } = fixture();
    await service.update({ id: 'teacher' }, 'mine', { name: '  Placement   Test 2026 ', isPublic: true });
    const saved = db.tables.cbt_exam_folders.find(folder => folder.id === 'mine');
    assert.equal(saved.name, 'Placement Test 2026');
    assert.equal(saved.is_public, true);
    await assert.rejects(service.update({ id: 'teacher' }, 'shared', { name: 'X' }), error => error.getStatus?.() === 403);
    await assert.rejects(service.update({ id: 'teacher' }, 'hidden', { name: 'X' }), error => error.getStatus?.() === 404);
    await service.update({ id: 'admin' }, 'hidden', { name: 'Diubah Admin' });
    await assert.rejects(service.update({ id: 'teacher' }, 'mine', { name: '   ' }), /Nama folder wajib diisi/);
});

test('a folder is deleted only when empty; moving its exam out makes it deletable', async () => {
    const { db, service } = fixture();
    await assert.rejects(service.remove({ id: 'teacher' }, 'mine'), /Folder masih berisi ujian/);
    assert.equal(db.tables.cbt_exam_folders.length, 4);
    await service.moveExam({ id: 'teacher' }, 'quiz', null);
    assert.equal(db.tables.cbt_exams.find(exam => exam.id === 'quiz').exam_folder_id, null);
    await service.remove({ id: 'teacher' }, 'mine');
    assert.equal(db.tables.cbt_exam_folders.some(folder => folder.id === 'mine'), false);
    assert.equal(db.tables.cbt_exams.length, 3, 'menghapus folder tidak menghapus ujian');
});

test('exams move only into visible folders of the same school, and ASAS/AM exams stay in their schedule folder', async () => {
    const { db, service } = fixture();
    await service.moveExam({ id: 'teacher' }, 'loose', 'shared');
    assert.equal(db.tables.cbt_exams.find(exam => exam.id === 'loose').exam_folder_id, 'shared');
    await assert.rejects(service.moveExam({ id: 'teacher' }, 'loose', 'hidden'), /tidak ditemukan atau bersifat pribadi/);
    await assert.rejects(service.moveExam({ id: 'teacher' }, 'loose', 'elsewhere'), /tidak ditemukan di sekolah ini/);
    await assert.rejects(service.moveExam({ id: 'proctor' }, 'asas', 'shared'), /ASAS\/ASAT\/AM/);
    assert.equal(db.tables.cbt_exams.find(exam => exam.id === 'asas').exam_folder_id, null);
});

test('exam lists show folder names only for folders the viewer may see', async () => {
    const { service } = fixture();
    const forTeacher = await service.visibleNames({ id: 'teacher' }, 'school', ['mine', 'shared', 'hidden']);
    assert.deepEqual([...forTeacher.keys()].sort(), ['mine', 'shared']);
    const forAdmin = await service.visibleNames({ id: 'admin' }, 'school', ['mine', 'hidden']);
    assert.equal(forAdmin.get('hidden'), 'Pribadi Proktor');
    assert.equal((await service.visibleNames({ id: 'teacher' }, 'school', [])).size, 0);
});

test('a missing exam folder table (migration not applied) keeps exam lists working', async () => {
    const { db, service } = fixture();
    const from = db.from.bind(db);
    db.from = table => table === 'cbt_exam_folders'
        ? { select: () => ({ eq: () => ({ order: async () => ({ data: null, error: { code: '42P01', message: 'relation does not exist' } }),
            in: async () => ({ data: null, error: { code: '42P01', message: 'relation does not exist' } }) }) }) }
        : from(table);
    assert.deepEqual(await service.list({ id: 'teacher' }, 'school'), []);
    assert.equal((await service.visibleNames({ id: 'teacher' }, 'school', ['mine'])).size, 0);
});

test('migration adds the folder table and a same-school foreign key that blocks deleting non-empty folders', () => {
    const sql = fs.readFileSync(path.resolve(__dirname, '../../../database/migrations/20261130_01_exam_folders.sql'), 'utf8');
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.cbt_exam_folders/);
    assert.match(sql, /ADD COLUMN IF NOT EXISTS exam_folder_id uuid/);
    assert.match(sql, /FOREIGN KEY \(exam_folder_id, organization_id\)\s+REFERENCES public\.cbt_exam_folders\(id, organization_id\) ON DELETE RESTRICT/);
    assert.match(sql, /cbt_exam_folders_client_request_unique/);
});

test('every exam folder endpoint the web app calls has a Next.js proxy route', () => {
    // The web app reaches the API only through per-path route files; a missing
    // file answers 404 even though the API endpoint exists.
    const api = path.resolve(__dirname, '../../web/app/api/proctor');
    const routes = [
        ['exam-folders/route.ts', ['GET', 'POST'], "'/proctor/exam-folders'"],
        ['exam-folders/[folderId]/route.ts', ['PATCH', 'DELETE'], '/proctor/exam-folders/${'],
        ['exams/[examId]/folder/route.ts', ['PUT'], '/folder`'],
    ];
    for (const [file, methods, target] of routes) {
        const source = fs.readFileSync(path.join(api, file), 'utf8');
        for (const method of methods) assert.ok(source.includes(`export async function ${method}(`), `${file} ${method}`);
        assert.ok(source.includes(target), `${file} meneruskan ke ${target}`);
    }
    const client = fs.readFileSync(path.resolve(__dirname, '../../web/lib/api/proctor.ts'), 'utf8');
    assert.match(client, /'\/api\/proctor\/exam-folders'/);
    assert.match(client, /\/api\/proctor\/exams\/\$\{encodeURIComponent\(examId\)\}\/folder/);
});
