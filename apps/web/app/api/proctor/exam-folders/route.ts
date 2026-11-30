import { proxyGet,proxyJson } from '@/lib/nest-proxy';
import { NextRequest } from 'next/server';

// Folder ujian biasa (pengelompokan saja). Lihat ExamFoldersService di API.
export async function GET(request: NextRequest) {
    return proxyGet(request, '/proctor/exam-folders');
}

export async function POST(request: NextRequest) {
    return proxyJson(request, '/proctor/exam-folders');
}
