import { proxyGet } from '@/lib/nest-proxy';
import { NextRequest } from 'next/server';

export async function GET(
    request: NextRequest,
    context: { params: Promise<{ examId: string }> },
) {
    const { examId } = await context.params;
    // Hanya parameter yang dikenal yang diteruskan: ?with= (gabungan ujian per kelas)
    // dan ?kelas= (analisis/export satu kelas).
    const forwarded = new URLSearchParams();
    for (const key of ['with', 'kelas']) {
        const value = request.nextUrl.searchParams.get(key);
        if (value) forwarded.set(key, value);
    }
    const query = forwarded.size ? `?${forwarded.toString()}` : '';
    return proxyGet(request, `/proctor/exams/${encodeURIComponent(examId)}/item-analysis${query}`);
}
