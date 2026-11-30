const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('ts-node').register({ project: path.resolve(__dirname, '../tsconfig.json'), transpileOnly: true });
const { fixtureDb } = require('./fixture-db.cjs');
const { ExamMonitoringService } = require('../src/proctor/exam-monitoring.service.ts');

// Export hasil per kelas: ujian yang ditugaskan ke beberapa kelas dapat diekspor
// untuk satu kelas saja, dengan analisis butir yang dihitung untuk kelas itu.
const now = '2026-09-20T00:00:00.000Z';
function fixture() {
    const db = fixtureDb({
        cbt_exams: [{ id: 'exam', question_bank_id: 'bank', organization_id: 'school', metadata: {} }],
        cbt_exam_attempts: [
            { id: 'a1', exam_id: 'exam', user_id: 's1', status: 'submitted', total_score: 100, profiles: { full_name: 'Ani', identity_number: '001' } },
            { id: 'a2', exam_id: 'exam', user_id: 's2', status: 'submitted', total_score: 0, profiles: { full_name: 'Budi', identity_number: '002' } },
            { id: 'a3', exam_id: 'exam', user_id: 's3', status: 'submitted', total_score: 50, profiles: { full_name: 'Citra', identity_number: '003' } },
        ],
        cbt_exam_question_snapshots: [{ exam_id: 'exam', order_number: 1, question_snapshot: { id: 'q', type: 'mcq', question_text: 'Soal', bank_question_options: [{ id: 'o', option_text: 'A', is_correct: true }] } }],
        cbt_answers: [
            { attempt_id: 'a1', question_id: 'q', selected_option_id: 'o', essay_answer: null, is_correct: true, score: 1 },
            { attempt_id: 'a2', question_id: 'q', selected_option_id: 'o', essay_answer: null, is_correct: true, score: 1 },
            { attempt_id: 'a3', question_id: 'q', selected_option_id: 'o', essay_answer: null, is_correct: true, score: 1 },
        ],
    }, [], { now });
    const posted = [];
    const service = new ExamMonitoringService(db, { assertExamMonitoring: async () => undefined, assertExamStaff: async () => {} },
        { post: async (_url, body) => { posted.push(body); return { items: [], matrix: [] }; } },
        { retryPendingAutoSubmissions: async () => ({ recovered: 0, failed: 0 }) }, {});
    // Kelas peserta dari penugasan ujian; s3 ditugaskan lewat dua kelas.
    service.loadAssignedStudents = async () => ({ classByUser: new Map([['s1', 'XI A'], ['s2', 'XI B'], ['s3', 'XI A, XI B']]) });
    service.reportSchoolProfile = async () => null;
    return { service, posted };
}

const names = participants => participants.map(participant => participant.student_name).sort();

test('item analysis for one class includes only that class participants and their answers', async () => {
    const { service, posted } = fixture();
    const result = await service.getItemAnalysis({}, 'exam', [], 'XI A');
    assert.deepEqual(names(posted[0].participants), ['Ani', 'Citra']);
    assert.deepEqual(result.answers.map(answer => answer.attempt_id).sort(), ['a1', 'a3']);
});

test('without a class every participant is analysed, as before', async () => {
    const { service, posted } = fixture();
    const result = await service.getItemAnalysis({}, 'exam');
    assert.deepEqual(names(posted[0].participants), ['Ani', 'Budi', 'Citra']);
    assert.equal(result.answers.length, 3);
});

test('a student assigned through two classes counts for either class; an empty class returns no analysis', async () => {
    const { service, posted } = fixture();
    await service.getItemAnalysis({}, 'exam', [], 'XI B');
    assert.deepEqual(names(posted[0].participants), ['Budi', 'Citra']);
    const empty = await service.getItemAnalysis({}, 'exam', [], 'XII C');
    assert.equal(empty.detailed, null);
    assert.deepEqual(empty.answers, []);
});

test('the class filter reaches the API through the web proxy and the export follows the class filter', () => {
    const web = path.resolve(__dirname, '../../web');
    const proxy = fs.readFileSync(path.join(web, 'app/api/proctor/exams/[examId]/item-analysis/route.ts'), 'utf8');
    assert.ok(proxy.includes("['with', 'kelas']"), 'proxy meneruskan ?kelas=');
    const client = fs.readFileSync(path.join(web, 'lib/api/proctor.ts'), 'utf8');
    assert.ok(client.includes("params.set('kelas', className.trim())"));
    const controller = fs.readFileSync(path.resolve(__dirname, '../src/proctor/proctor.controller.ts'), 'utf8');
    assert.ok(controller.includes("@Query('kelas') className?: string"));
    const workspace = fs.readFileSync(path.join(web, 'app/components/monitoring/ParticipantsWorkspace.tsx'), 'utf8');
    assert.ok(workspace.includes('getExamAnswersForAnalysisAction(focusId, [], exportClass)'));
    assert.ok(workspace.includes('allAttempts.filter(row => inClass(row, exportClass))'));
});
