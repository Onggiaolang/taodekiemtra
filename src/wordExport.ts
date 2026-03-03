import {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  AlignmentType, BorderStyle, WidthType, ShadingType,
  PageBreak, ImageRun, TabStopType, TabStopPosition,
  VerticalAlign,
} from 'docx';
import { saveAs } from 'file-saver';
import type { Question, ExamInfo, ImageDataMap } from './types';

// ============================================================================
// CONSTANTS
// ============================================================================
const SECTION_ORDER = ['Trắc nghiệm', 'Đúng sai', 'Trả lời ngắn', 'Tự luận'];
const SECTION_LABELS: Record<string, string> = {
  'Trắc nghiệm': 'PHẦN TRẮC NGHIỆM',
  'Đúng sai': 'PHẦN ĐÚNG SAI',
  'Trả lời ngắn': 'PHẦN TRẢ LỜI NGẮN',
  'Tự luận': 'PHẦN TỰ LUẬN',
};

const FONT = 'Times New Roman';
const BLUE = '0070C0';
const RED = 'FF0000';

const DOTS = '......................................................................................................................................................................................................................................';

// Chiều rộng tối đa (px) để ảnh không vượt lề trang A4
// A4 content width ≈ (11906 - 1418 - 1134) twips / 914 * 37.8 ≈ 490px
const MAX_IMG_WIDTH_PX = 490;

/**
 * Đọc kích thước thật của ảnh từ base64.
 * Nếu rộng hơn MAX_IMG_WIDTH_PX thì scale xuống giữ tỉ lệ.
 * Trả về { width, height } tính bằng px cho ImageRun.
 */
async function getImageDisplaySize(
  base64: string,
  mimeType: string
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let w = img.naturalWidth || 300;
      let h = img.naturalHeight || 200;
      if (w > MAX_IMG_WIDTH_PX) {
        h = Math.round((h * MAX_IMG_WIDTH_PX) / w);
        w = MAX_IMG_WIDTH_PX;
      }
      resolve({ width: w, height: h });
    };
    img.onerror = () => resolve({ width: 300, height: 200 });
    img.src = `data:${mimeType || 'image/png'};base64,${base64}`;
  });
}

// ============================================================================
// EXPORTS / UTILITIES
// ============================================================================

export function normalizeType(type: string): string {
  // Normalize slashes/dashes to spaces trước khi so sánh
  // VD: "Đúng/sai" → "đúng sai", "Trả-lời-ngắn" → "trả lời ngắn"
  const t = (type || '').toLowerCase().replace(/[\/\-]/g, ' ').replace(/\s+/g, ' ').trim();
  for (const s of SECTION_ORDER) {
    if (t.includes(s.toLowerCase())) return s;
  }
  return type;
}

/**
 * ★ Thu thập tất cả Drive IDs từ marker [IMAGE:driveId] trong text câu hỏi.
 * Dùng ở App.tsx để fetch ảnh trước khi export.
 */
export function collectInlineImageIds(questions: Question[]): string[] {
  const ids = new Set<string>();
  const re = /\[IMAGE:([^\]]+)\]/g;
  for (const q of questions) {
    const fields = [q.question_text, q.option_A, q.option_B, q.option_C, q.option_D, q.solution];
    for (const text of fields) {
      if (!text) continue;
      const localRe = /\[IMAGE:([^\]]+)\]/g;
      let m: RegExpExecArray | null;
      while ((m = localRe.exec(text)) !== null) {
        ids.add(m[1].trim());
      }
    }
  }
  return Array.from(ids);
}

// ============================================================================
// TEXT / IMAGE HELPERS
// ============================================================================

function textRuns(text: string, bold = false, color?: string, size = 24): TextRun[] {
  const s = String(text || '');
  if (!s) return [new TextRun({ text: '', size, font: FONT })];
  return [new TextRun({ text: s, bold, size, font: FONT, color })];
}

function blueLabel(text: string, size = 24): TextRun {
  return new TextRun({ text, bold: true, size, font: FONT, color: BLUE });
}

/**
 * ★ Parse text có chứa marker [IMAGE:driveId] thành mảng Paragraph.
 *
 * - Phần text → TextRun bình thường
 * - Marker [IMAGE:id] → Paragraph căn giữa chứa ImageRun với kích thước gốc
 * - prefixRuns: các runs đặt ở đầu đoạn đầu tiên (VD: "Câu 1. ")
 * - imageSizeMap: map imageId → {width, height} đã tính sẵn (giữ tỉ lệ gốc)
 */
function buildParagraphsFromText(
  text: string,
  imageDataMap: ImageDataMap,
  prefixRuns: TextRun[] = [],
  spacing: { before?: number; after?: number } = { before: 100, after: 60 },
  size = 24,
  imageSizeMap: Record<string, { width: number; height: number }> = {}
): Paragraph[] {
  const result: Paragraph[] = [];

  const parts = text.split(/(\[IMAGE:[^\]]+\])/);
  let pendingRuns: TextRun[] = [...prefixRuns];
  let isFirst = true;

  const flushText = (extraSpacing?: { before?: number; after?: number }) => {
    result.push(new Paragraph({
      spacing: isFirst ? spacing : (extraSpacing || { after: 40 }),
      children: pendingRuns.length > 0
        ? pendingRuns
        : [new TextRun({ text: '', size, font: FONT })],
    }));
    isFirst = false;
    pendingRuns = [];
  };

  for (const part of parts) {
    const imgMatch = part.match(/^\[IMAGE:([^\]]+)\]$/);
    if (imgMatch) {
      flushText();
      const imageId = imgMatch[1].trim();
      const imgData = imageDataMap[imageId];
      if (imgData?.base64 && !imgData.error) {
        try {
          const bytes = Uint8Array.from(atob(imgData.base64), c => c.charCodeAt(0));
          const imgType = (imgData.mimeType || '').includes('jpeg') ? 'jpg' : 'png';
          // ★ Dùng kích thước đã tính sẵn (giữ tỉ lệ gốc), fallback 300x200
          const { width, height } = imageSizeMap[imageId] || { width: 300, height: 200 };
          result.push(new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 80, after: 80 },
            children: [
              new ImageRun({
                data: bytes,
                transformation: { width, height },
                type: imgType as any,
              }),
            ],
          }));
        } catch {
          result.push(new Paragraph({
            spacing: { after: 40 },
            children: [new TextRun({ text: `[Hình: ${imageId}]`, italics: true, size, font: FONT, color: '888888' })],
          }));
        }
      } else {
        result.push(new Paragraph({
          spacing: { after: 40 },
          children: [new TextRun({ text: `[Hình: ${imageId}]`, italics: true, size, font: FONT, color: 'AAAAAA' })],
        }));
      }
    } else if (part) {
      pendingRuns.push(...textRuns(part, false, undefined, size));
    }
  }

  if (pendingRuns.length > 0 || isFirst) flushText();
  return result;
}

// ============================================================================
// ĐÚNG SAI ANSWER HELPERS
// ============================================================================

function parseDungSaiAnswer(answerKey: string): Record<string, boolean> {
  const parts = (answerKey || '').split('-').map(s => s.trim().toUpperCase());
  return {
    A: parts[0] === 'Đ',
    B: parts[1] === 'Đ',
    C: parts[2] === 'Đ',
    D: parts[3] === 'Đ',
  };
}

function dungSaiAnswerRuns(answerKey: string): TextRun[] {
  const map = parseDungSaiAnswer(answerKey);
  const labels = ['a', 'b', 'c', 'd'];
  const letters = ['A', 'B', 'C', 'D'];
  const runs: TextRun[] = [];
  for (let i = 0; i < 4; i++) {
    if (i > 0) runs.push(new TextRun({ text: '    ', size: 22, font: FONT }));
    runs.push(new TextRun({ text: `${labels[i]}) `, bold: true, size: 22, font: FONT, color: RED }));
    runs.push(new TextRun({ text: map[letters[i]] ? 'Đúng' : 'Sai', bold: true, size: 22, font: FONT, color: RED }));
  }
  return runs;
}

// ============================================================================
// MAIN EXPORT
// ============================================================================

export async function generateAndDownload(
  examInfo: ExamInfo,
  questions: Question[],
  imageDataMap: ImageDataMap,
  onStatus?: (msg: string) => void,
) {
  onStatus?.('Đang tạo file Word...');

  // Group & sort
  const grouped: Record<string, Question[]> = {};
  for (const q of questions) {
    const norm = normalizeType(q.question_type);
    if (!grouped[norm]) grouped[norm] = [];
    grouped[norm].push(q);
  }
  const orderedSections = SECTION_ORDER.filter(s => grouped[s]?.length);

  // ★ Pre-compute kích thước thật của TẤT CẢ ảnh (giữ tỉ lệ gốc, scale nếu quá rộng)
  onStatus?.('Đang tính kích thước hình ảnh...');
  const imageSizeMap: Record<string, { width: number; height: number }> = {};
  await Promise.all(
    Object.entries(imageDataMap).map(async ([id, imgData]) => {
      if (imgData?.base64 && !imgData.error) {
        imageSizeMap[id] = await getImageDisplaySize(imgData.base64, imgData.mimeType || 'image/png');
      }
    })
  );

  const children: any[] = [];
  const center = AlignmentType.CENTER;

  // ---- HEADER ----
  children.push(p(center, 0, [run(examInfo.schoolName || 'TRƯỜNG ...', true, 24)]));
  children.push(p(center, 200, [run(examInfo.department || 'Tổ Toán', false, 24)]));
  children.push(p(center, 0, [run('ĐỀ KIỂM TRA ' + (examInfo.examType || ''), true, 28)]));
  children.push(p(center, 0, [run(examInfo.subject || 'TOÁN', true, 26)]));
  children.push(p(center, 0, [run('Khối: ' + (examInfo.grade || ''), false, 24)]));
  children.push(p(center, 100, [run('Thời gian: ' + (examInfo.duration || '45') + ' phút', false, 24, true)]));

  children.push(new Paragraph({
    spacing: { after: 200 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000' } },
    children: [],
  }));

  // ---- QUESTIONS ----
  let counter = 0;

  for (const sectionType of orderedSections) {
    const qs = grouped[sectionType];
    const label = SECTION_LABELS[sectionType] || 'PHẦN ' + sectionType.toUpperCase();
    const norm = normalizeType(sectionType);

    children.push(new Paragraph({
      spacing: { before: 200, after: 100 },
      children: [new TextRun({ text: label, bold: true, size: 26, font: FONT, underline: {} })],
    }));

    for (const q of qs) {
      counter++;

      // ★ Question text: parse inline [IMAGE:xxx] markers
      const questionPrefixRuns: TextRun[] = [blueLabel(`Câu ${counter}. `)];
      const questionParas = buildParagraphsFromText(
        q.question_text,
        imageDataMap,
        questionPrefixRuns,
        { before: 120, after: 60 },
        24,
        imageSizeMap
      );
      children.push(...questionParas);

      // Legacy: image_id riêng (ảnh gắn với câu hỏi, không inline trong text)
      if (q.image_id && imageDataMap[q.image_id]?.base64 && !imageDataMap[q.image_id]?.error) {
        try {
          const img = imageDataMap[q.image_id];
          const bytes = Uint8Array.from(atob(img.base64), c => c.charCodeAt(0));
          const imgType = (img.mimeType || '').includes('jpeg') ? 'jpg' : 'png';
          // ★ Dùng kích thước đã tính sẵn
          const { width, height } = imageSizeMap[q.image_id] || { width: 300, height: 200 };
          children.push(new Paragraph({
            alignment: center,
            spacing: { before: 60, after: 60 },
            children: [new ImageRun({ data: bytes, transformation: { width, height }, type: imgType as any })],
          }));
        } catch { /* skip */ }
      }

      // ==============================================================
      // TRẮC NGHIỆM
      // ==============================================================
      if (norm === 'Trắc nghiệm') {
        const opts = [
          { l: 'A', t: q.option_A },
          { l: 'B', t: q.option_B },
          { l: 'C', t: q.option_C },
          { l: 'D', t: q.option_D },
        ].filter(o => o.t?.trim());

        for (let i = 0; i < opts.length; i += 2) {
          const hasInlineImg = opts[i].t.includes('[IMAGE:') || (i + 1 < opts.length && opts[i + 1].t.includes('[IMAGE:'));

          if (hasInlineImg) {
            // Render từng option một dòng nếu có inline image
            for (let j = i; j < Math.min(i + 2, opts.length); j++) {
              const optParas = buildParagraphsFromText(
                opts[j].t,
                imageDataMap,
                [new TextRun({ text: '     ', size: 24, font: FONT }), blueLabel(`${opts[j].l}. `)],
                { after: 20 },
                24,
                imageSizeMap
              );
              children.push(...optParas);
            }
          } else {
            const runs: TextRun[] = [];
            runs.push(new TextRun({ text: '     ', size: 24, font: FONT }));
            runs.push(blueLabel(`${opts[i].l}. `));
            runs.push(...textRuns(opts[i].t));
            if (i + 1 < opts.length) {
              runs.push(new TextRun({ text: '\t', size: 24, font: FONT }));
              runs.push(blueLabel(`${opts[i + 1].l}. `));
              runs.push(...textRuns(opts[i + 1].t));
            }
            children.push(new Paragraph({
              spacing: { after: 20 },
              tabStops: [{ type: TabStopType.LEFT, position: TabStopPosition.MAX / 2 }],
              children: runs,
            }));
          }
        }
      }

      // ==============================================================
      // ĐÚNG SAI
      // ==============================================================
      if (norm === 'Đúng sai') {
        const opts = [
          { l: 'a', t: q.option_A },
          { l: 'b', t: q.option_B },
          { l: 'c', t: q.option_C },
          { l: 'd', t: q.option_D },
        ].filter(o => o.t?.trim());

        for (let i = 0; i < opts.length; i += 2) {
          const hasInlineImg = opts[i].t.includes('[IMAGE:') || (i + 1 < opts.length && opts[i + 1].t.includes('[IMAGE:'));

          if (hasInlineImg) {
            for (let j = i; j < Math.min(i + 2, opts.length); j++) {
              const optParas = buildParagraphsFromText(
                opts[j].t,
                imageDataMap,
                [new TextRun({ text: '     ', size: 24, font: FONT }), blueLabel(`${opts[j].l}) `)],
                { after: 20 },
                24,
                imageSizeMap
              );
              children.push(...optParas);
            }
          } else {
            const runs: TextRun[] = [];
            runs.push(new TextRun({ text: '     ', size: 24, font: FONT }));
            runs.push(blueLabel(`${opts[i].l}) `));
            runs.push(...textRuns(opts[i].t));
            if (i + 1 < opts.length) {
              runs.push(new TextRun({ text: '\t', size: 24, font: FONT }));
              runs.push(blueLabel(`${opts[i + 1].l}) `));
              runs.push(...textRuns(opts[i + 1].t));
            }
            children.push(new Paragraph({
              spacing: { after: 20 },
              tabStops: [{ type: TabStopType.LEFT, position: TabStopPosition.MAX / 2 }],
              children: runs,
            }));
          }
        }
      }

      // ==============================================================
      // TRẢ LỜI NGẮN
      // ==============================================================
      if (norm === 'Trả lời ngắn') {
        const border = { style: BorderStyle.SINGLE, size: 6, color: '000000' };
        const borders = { top: border, bottom: border, left: border, right: border };
        const boxSize = 600;
        const cells: TableCell[] = [];
        for (let b = 0; b < 4; b++) {
          cells.push(new TableCell({
            borders,
            width: { size: boxSize, type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            children: [new Paragraph({ alignment: center, children: [new TextRun({ text: ' ', size: 28, font: FONT })] })],
          }));
        }
        children.push(new Paragraph({
          spacing: { before: 80, after: 40 },
          children: [new TextRun({ text: '     ', size: 24, font: FONT }), blueLabel('Đáp án: ')],
        }));
        children.push(new Table({ width: { size: boxSize * 4 + 200, type: WidthType.DXA }, rows: [new TableRow({ children: cells })] }));
        children.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
      }

      // ==============================================================
      // TỰ LUẬN
      // ==============================================================
      if (norm === 'Tự luận') {
        for (let l = 0; l < 4; l++) {
          children.push(new Paragraph({
            spacing: { after: 20 },
            children: [new TextRun({ text: DOTS, size: 24, font: FONT, color: 'CCCCCC' })],
          }));
        }
      }
    }
  }

  // ==================================================================
  // ĐÁP ÁN
  // ==================================================================
  children.push(new Paragraph({ children: [new PageBreak()] }));
  children.push(p(center, 200, [run('ĐÁP ÁN', true, 30)]));

  counter = 0;
  for (const sectionType of orderedSections) {
    const qs = grouped[sectionType];
    const label = SECTION_LABELS[sectionType] || sectionType.toUpperCase();
    const norm = normalizeType(sectionType);

    children.push(new Paragraph({
      spacing: { before: 160, after: 80 },
      children: [new TextRun({ text: label, bold: true, size: 24, font: FONT, underline: {} })],
    }));

    if (norm === 'Trắc nghiệm') {
      const perRow = 10;
      for (let start = 0; start < qs.length; start += perRow) {
        const batch = qs.slice(start, start + perRow);
        const bdr = { style: BorderStyle.SINGLE, size: 1, color: '000000' };
        const borders = { top: bdr, bottom: bdr, left: bdr, right: bdr };
        const cellW = Math.floor(9000 / Math.min(perRow, batch.length));
        const hCells = batch.map(() => {
          counter++;
          return new TableCell({
            borders, width: { size: cellW, type: WidthType.DXA },
            shading: { fill: 'D9E2F3', type: ShadingType.CLEAR },
            children: [p(center, 0, [run(String(counter), true, 20)])],
          });
        });
        let tmpCounter = counter - batch.length;
        const aCells = batch.map(q => {
          tmpCounter++;
          return new TableCell({
            borders, width: { size: cellW, type: WidthType.DXA },
            children: [p(center, 0, [run(q.answer_key || '', true, 22, false, RED)])],
          });
        });
        children.push(new Table({ width: { size: 9000, type: WidthType.DXA }, rows: [new TableRow({ children: hCells }), new TableRow({ children: aCells })] }));
        children.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
      }
    }

    if (norm === 'Đúng sai') {
      for (const q of qs) {
        counter++;
        children.push(new Paragraph({
          spacing: { after: 40 },
          children: [
            new TextRun({ text: `Câu ${counter}: `, bold: true, size: 22, font: FONT }),
            ...dungSaiAnswerRuns(q.answer_key),
          ],
        }));
        if (q.solution) {
          children.push(new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({ text: 'Lời giải: ', bold: true, italics: true, size: 22, font: FONT }),
              ...textRuns(q.solution, false, undefined, 22),
            ],
          }));
        }
      }
    }

    if (norm === 'Trả lời ngắn' || norm === 'Tự luận') {
      for (const q of qs) {
        counter++;
        children.push(new Paragraph({
          spacing: { after: 60 },
          children: [
            new TextRun({ text: `Câu ${counter}: `, bold: true, size: 24, font: FONT }),
            ...textRuns(q.answer_key || q.solution || '(Xem lời giải)', false, RED),
          ],
        }));
        if (q.solution && q.solution !== q.answer_key) {
          children.push(new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({ text: 'Lời giải: ', bold: true, italics: true, size: 22, font: FONT }),
              ...textRuns(q.solution, false, undefined, 22),
            ],
          }));
        }
      }
    }
  }

  children.push(new Paragraph({ spacing: { before: 300 }, children: [] }));
  children.push(p(center, 0, [run('--- HẾT ---', true, 24)]));

  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: 24 } } } },
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1134, right: 1134, bottom: 1134, left: 1418 },
        },
      },
      children,
    }],
  });

  const blob = await Packer.toBlob(doc);
  const fileName = `De_KT_${examInfo.subject}_Khoi${examInfo.grade}_${Date.now()}.docx`;
  saveAs(blob, fileName);
  return fileName;
}

// ---- Tiny helpers ----
function p(alignment: (typeof AlignmentType)[keyof typeof AlignmentType], after: number, children: TextRun[]) {
  return new Paragraph({ alignment, spacing: { after }, children });
}

function run(text: string, bold = false, size = 24, italics = false, color?: string): TextRun {
  return new TextRun({ text, bold, size, font: FONT, italics, color });
}
