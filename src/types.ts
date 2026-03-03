export interface Question {
  exam_id: string;
  level: string;
  question_type: string;
  question_text: string;
  image_id: string;
  option_A: string;
  option_B: string;
  option_C: string;
  option_D: string;
  answer_key: string;
  solution: string;
  topic: string;
  grade: string;
}

export interface MatrixItem {
  id: number;
  grade: string;
  topic: string;
  question_type: string;
  level: string;
  count: number;
}

export interface ExamInfo {
  schoolName: string;
  department: string;
  subject: string;
  examType: string;
  duration: string;
  grade: string;
}

export interface FilterOptions {
  types: string[];
  levels: string[];
  counts: Record<string, number>;
}

export interface ImageData {
  base64: string;
  mimeType: string;
  error?: string;
}

export type ImageDataMap = Record<string, ImageData>;
