import type { Question, MatrixItem, FilterOptions, ImageDataMap } from './types';

export async function apiCall<T = any>(url: string, action: string, params: Record<string, any> = {}): Promise<T> {
  const body = { action, ...params };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (json.status !== 'success') throw new Error(json.message || 'API Error');
  return json.data as T;
}

export const ping = (url: string) => apiCall(url, 'ping');

export const getGrades = (url: string) => apiCall<string[]>(url, 'getGrades');

export const getTopics = (url: string, grade: string) =>
  apiCall<string[]>(url, 'getTopics', { grade });

export const getFilterOptions = (url: string, grade: string, topic: string) =>
  apiCall<FilterOptions>(url, 'getFilterOptions', { grade, topic });

/** ★ MỚI: Lấy toàn bộ câu hỏi theo filter để hiển thị danh sách tick chọn */
export const getQuestionsList = (
  url: string,
  grade: string,
  topic: string,
  question_type: string,
  level: string
) => apiCall<Question[]>(url, 'getQuestionsList', { grade, topic, question_type, level });

export const getQuestionsForExam = (url: string, matrix: MatrixItem[]) =>
  apiCall<{ questions: Question[]; errors: string[] }>(url, 'getQuestionsForExam', { matrix });

export const getImagesBase64 = (url: string, imageIds: string[]) =>
  apiCall<ImageDataMap>(url, 'getImagesBase64', { imageIds });
