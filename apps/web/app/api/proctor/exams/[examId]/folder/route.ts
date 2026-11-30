import { proxyJson } from '@/lib/nest-proxy';
import { NextRequest } from 'next/server';

/** Masukkan ujian ke folder ujian biasa, atau keluarkan (folderId null). */
export async function PUT(
    request: NextRequest,
    context: { params: Promise<{ examId: string }> },
) {
    const { examId } = await context.params;
    return proxyJson(request, `/proctor/exams/${encodeURIComponent(examId)}/folder`, 'PUT');
}
