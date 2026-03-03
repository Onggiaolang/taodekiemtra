// ============================================================================
// TẠO ĐỀ KIỂM TRA - GOOGLE APPS SCRIPT (ĐƠN GIẢN)
// Chỉ phục vụ: Chọn khối → Chủ đề → Loại câu hỏi → Mức độ → Xuất Word
// ============================================================================

// ★ THAY BẰNG ID GOOGLE SHEET CỦA BẠN
const SPREADSHEET_ID = '1adod6NE3uPzZ9vhul7x4JiGBQa5y1_xptAN3s3ummhw';
const SHEET_NAME = 'Questions';

// ============================================================================
// 1. HTTP HANDLERS
// ============================================================================

function doGet(e) {
  return handleRequest(e);
}

function doPost(e) {
  return handleRequest(e);
}

function handleRequest(e) {
  try {
    let data = {};
    
    if (e && e.parameter) {
      data = e.parameter;
      if (e.parameter.payload) {
        try { data = { ...data, ...JSON.parse(e.parameter.payload) }; } catch(err) {}
      }
    }
    
    if (e && e.postData && e.postData.contents) {
      try { data = JSON.parse(e.postData.contents); } catch(err) {}
    }

    const action = data.action;

    switch(action) {
      case 'ping':
        return respond('success', { message: 'Exam Creator API Online', time: new Date().toISOString() });

      case 'getGrades':
        return handleGetGrades();

      case 'getTopics':
        return handleGetTopics(data.grade);

      case 'getFilterOptions':
        return handleGetFilterOptions(data.grade, data.topic);
      
      case 'getQuestionsForExam':
        return handleGetQuestionsForExam(data.matrix);
      
      case 'getImageBase64':
        return handleGetImageBase64(data.imageId);

      case 'getImagesBase64':
        return handleGetImagesBase64(data.imageIds);

      default:
        return respond('error', null, 'Unknown action: ' + action);
    }
  } catch(error) {
    return respond('error', null, error.toString());
  }
}

// ============================================================================
// 2. HANDLERS
// ============================================================================

/** Lấy danh sách khối (grade) có trong sheet */
function handleGetGrades() {
  const data = getSheetData();
  const grades = new Set();
  for (let i = 0; i < data.length; i++) {
    const g = String(data[i].grade || '').trim();
    if (g) grades.add(g);
  }
  const sorted = Array.from(grades).sort((a, b) => Number(a) - Number(b));
  return respond('success', sorted);
}

/** Lấy danh sách chủ đề theo khối */
function handleGetTopics(grade) {
  if (!grade) return respond('error', null, 'Thiếu tham số grade');
  const data = getSheetData();
  const topics = new Set();
  for (let i = 0; i < data.length; i++) {
    if (String(data[i].grade).trim() === String(grade).trim()) {
      const t = String(data[i].topic || '').trim();
      if (t) topics.add(t);
    }
  }
  return respond('success', Array.from(topics).sort());
}

/** Lấy loại câu hỏi + mức độ + số lượng cho 1 chủ đề */
function handleGetFilterOptions(grade, topic) {
  if (!grade || !topic) return respond('error', null, 'Thiếu grade hoặc topic');
  const data = getSheetData();
  const types = new Set();
  const levels = new Set();
  const countMap = {};
  
  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    if (String(row.grade).trim() === String(grade).trim() && 
        String(row.topic).trim() === String(topic).trim()) {
      const qt = String(row.question_type || '').trim();
      const lv = String(row.level || '').trim();
      if (qt) types.add(qt);
      if (lv) levels.add(lv);
      if (qt && lv) {
        const key = qt + '|||' + lv;
        countMap[key] = (countMap[key] || 0) + 1;
      }
    }
  }
  
  const typeOrder = ['Trắc nghiệm', 'Đúng sai', 'Trả lời ngắn', 'Tự luận'];
  const sortedTypes = Array.from(types).sort((a, b) => {
    const ia = typeOrder.findIndex(t => a.toLowerCase().includes(t.toLowerCase()));
    const ib = typeOrder.findIndex(t => b.toLowerCase().includes(t.toLowerCase()));
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
  
  const levelOrder = ['Nhận biết', 'Thông hiểu', 'Vận dụng', 'Vận dụng cao'];
  const sortedLevels = Array.from(levels).sort((a, b) => {
    const ia = levelOrder.findIndex(l => a.toLowerCase().includes(l.toLowerCase()));
    const ib = levelOrder.findIndex(l => b.toLowerCase().includes(l.toLowerCase()));
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  return respond('success', { types: sortedTypes, levels: sortedLevels, counts: countMap });
}

/** Lấy câu hỏi theo ma trận đề */
function handleGetQuestionsForExam(matrix) {
  if (!matrix || !Array.isArray(matrix) || matrix.length === 0) {
    return respond('error', null, 'Ma trận đề trống');
  }
  
  const data = getSheetData();
  const result = [];
  const errors = [];
  
  for (let m = 0; m < matrix.length; m++) {
    const item = matrix[m];
    const { topic, question_type, level, count, grade } = item;
    
    const pool = [];
    for (let i = 0; i < data.length; i++) {
      const row = data[i];
      if (String(row.grade).trim() === String(grade).trim() &&
          String(row.topic).trim() === String(topic).trim() &&
          String(row.question_type).trim() === String(question_type).trim() &&
          String(row.level).trim() === String(level).trim()) {
        pool.push(row);
      }
    }
    
    if (pool.length === 0) {
      errors.push('Không có câu hỏi: ' + topic + ' - ' + question_type + ' - ' + level);
      continue;
    }
    
    shuffleArray(pool);
    const selected = pool.slice(0, parseInt(count) || 1);
    
    if (selected.length < parseInt(count)) {
      errors.push(topic + ' - ' + question_type + ' - ' + level + ': chỉ có ' + selected.length + '/' + count + ' câu');
    }
    
    result.push(...selected);
  }
  
  return respond('success', { questions: result, errors: errors });
}

/** Lấy base64 của 1 ảnh từ Google Drive */
function handleGetImageBase64(imageId) {
  if (!imageId) return respond('error', null, 'Thiếu imageId');
  try {
    const cleanId = extractDriveId(imageId);
    const file = DriveApp.getFileById(cleanId);
    const blob = file.getBlob();
    return respond('success', {
      base64: Utilities.base64Encode(blob.getBytes()),
      mimeType: blob.getContentType()
    });
  } catch(e) {
    return respond('error', null, 'Không thể lấy ảnh: ' + e.toString());
  }
}

/** Lấy base64 nhiều ảnh (batch) */
function handleGetImagesBase64(imageIds) {
  if (!imageIds || !Array.isArray(imageIds) || imageIds.length === 0) {
    return respond('success', {});
  }
  const images = {};
  for (let i = 0; i < imageIds.length; i++) {
    const id = imageIds[i];
    if (!id) continue;
    try {
      const cleanId = extractDriveId(id);
      const file = DriveApp.getFileById(cleanId);
      const blob = file.getBlob();
      images[id] = {
        base64: Utilities.base64Encode(blob.getBytes()),
        mimeType: blob.getContentType()
      };
    } catch(e) {
      images[id] = { error: e.toString() };
    }
  }
  return respond('success', images);
}

// ============================================================================
// 3. HELPERS
// ============================================================================

/**
 * Đọc dữ liệu từ sheet Questions
 * Hỗ trợ header tiếng Việt và tiếng Anh
 */
function getSheetData() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Không tìm thấy sheet: ' + SHEET_NAME);
  
  const rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  
  const headers = rows[0];
  const colMap = {};
  
  for (let j = 0; j < headers.length; j++) {
    const h = String(headers[j]).trim().toLowerCase();
    if (h === 'exam_id' || h === 'id') colMap.exam_id = j;
    else if (h === 'mức độ' || h === 'level' || h === 'muc do') colMap.level = j;
    else if (h === 'question_type' || h === 'loại câu hỏi') colMap.question_type = j;
    else if (h === 'question_text' || h === 'câu hỏi' || h === 'question') colMap.question_text = j;
    else if (h === 'image_id' || h === 'hình' || h === 'image') colMap.image_id = j;
    else if (h === 'option_a' || h === 'a') colMap.option_A = j;
    else if (h === 'option_b' || h === 'b') colMap.option_B = j;
    else if (h === 'option_c' || h === 'c') colMap.option_C = j;
    else if (h === 'option_d' || h === 'd') colMap.option_D = j;
    else if (h === 'answer_key' || h === 'đáp án' || h === 'dap an' || h === 'answer') colMap.answer_key = j;
    else if (h === 'solution' || h === 'lời giải' || h === 'loi giai') colMap.solution = j;
    else if (h === 'topic' || h === 'chủ đề' || h === 'chu de') colMap.topic = j;
    else if (h === 'grade' || h === 'khối' || h === 'lớp') colMap.grade = j;
  }
  
  const data = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const examId = colMap.exam_id !== undefined ? String(row[colMap.exam_id] || '').trim() : '';
    if (!examId) continue;
    
    data.push({
      exam_id: examId,
      level: colMap.level !== undefined ? String(row[colMap.level] || '').trim() : '',
      question_type: colMap.question_type !== undefined ? String(row[colMap.question_type] || '').trim() : '',
      question_text: colMap.question_text !== undefined ? String(row[colMap.question_text] || '') : '',
      image_id: colMap.image_id !== undefined ? String(row[colMap.image_id] || '').trim() : '',
      option_A: colMap.option_A !== undefined ? String(row[colMap.option_A] || '') : '',
      option_B: colMap.option_B !== undefined ? String(row[colMap.option_B] || '') : '',
      option_C: colMap.option_C !== undefined ? String(row[colMap.option_C] || '') : '',
      option_D: colMap.option_D !== undefined ? String(row[colMap.option_D] || '') : '',
      answer_key: colMap.answer_key !== undefined ? String(row[colMap.answer_key] || '') : '',
      solution: colMap.solution !== undefined ? String(row[colMap.solution] || '') : '',
      topic: colMap.topic !== undefined ? String(row[colMap.topic] || '').trim() : '',
      grade: colMap.grade !== undefined ? String(row[colMap.grade] || '').trim() : ''
    });
  }
  
  return data;
}

function extractDriveId(input) {
  if (!input) return '';
  input = String(input).trim();
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]+)/,
    /[?&]id=([a-zA-Z0-9_-]+)/,
    /\/open\?id=([a-zA-Z0-9_-]+)/,
    /uc\?.*id=([a-zA-Z0-9_-]+)/
  ];
  for (const p of patterns) {
    const match = input.match(p);
    if (match) return match[1];
  }
  if (!input.startsWith('http')) return input;
  return input;
}

function shuffleArray(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

function respond(status, data, message) {
  return ContentService
    .createTextOutput(JSON.stringify({ status, data, message: message || '' }))
    .setMimeType(ContentService.MimeType.JSON);
}
