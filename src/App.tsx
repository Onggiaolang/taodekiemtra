import { useState, useCallback, useEffect } from 'react';
import {
  Link2, Loader2, FileDown,
  CheckCircle2, AlertCircle, BookOpen, Settings2,
  Trash2, ListChecks, ChevronDown, ChevronUp,
} from 'lucide-react';
import * as api from './api';
import { normalizeType, generateAndDownload, collectInlineImageIds } from './wordExport';
import type { Question, ExamInfo, FilterOptions } from './types';

// ============================================================================
// HELPERS
// ============================================================================
const SECTION_ORDER = ['Trắc nghiệm', 'Đúng sai', 'Trả lời ngắn', 'Tự luận'];

function typeColor(type: string) {
  // Normalize slash → space để khớp cả "Đúng/sai" lẫn "Đúng sai"
  const t = (type || '').toLowerCase().replace(/[\/\-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.includes('trắc nghiệm')) return 'bg-teal-100 text-teal-800';
  if (t.includes('đúng sai')) return 'bg-amber-100 text-amber-800';
  if (t.includes('trả lời ngắn')) return 'bg-emerald-100 text-emerald-800';
  if (t.includes('tự luận')) return 'bg-rose-100 text-rose-800';
  return 'bg-gray-100 text-gray-800';
}

function levelColor(level: string) {
  const l = (level || '').toLowerCase();
  if (l.includes('nhận biết')) return 'text-emerald-600';
  if (l.includes('thông hiểu')) return 'text-blue-600';
  if (l.includes('vận dụng cao')) return 'text-red-600';
  if (l.includes('vận dụng')) return 'text-orange-600';
  return 'text-slate-500';
}

/** Xóa marker [IMAGE:...] và rút gọn text để hiển thị preview */
function previewText(text: string, maxLen = 130): string {
  return (text || '')
    .replace(/\[IMAGE:[^\]]+\]/g, '[Hình]')
    .replace(/\s+/g, ' ')
    .trim()
    .substring(0, maxLen);
}

// ============================================================================
// APP
// ============================================================================
export default function App() {
  // Connection
  const [gasUrl, setGasUrl] = useState(() => localStorage.getItem('gasUrl') || '');
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(false);

  // Status
  const [status, setStatus] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Grades / Topics
  const [grades, setGrades] = useState<string[]>([]);
  const [selectedGrade, setSelectedGrade] = useState('');
  const [topics, setTopics] = useState<string[]>([]);
  const [filterOpts, setFilterOpts] = useState<FilterOptions>({ types: [], levels: [], counts: {} });

  // Filter selectors
  const [selTopic, setSelTopic] = useState('');
  const [selType, setSelType] = useState('');
  const [selLevel, setSelLevel] = useState('');

  // ★ Question list (browser)
  const [questionList, setQuestionList] = useState<Question[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  // ★ Basket: câu hỏi đã chọn để tạo đề
  const [basket, setBasket] = useState<Question[]>([]);

  // Expand/collapse basket
  const [basketExpanded, setBasketExpanded] = useState(true);

  // Exam info
  const [examInfo, setExamInfo] = useState<ExamInfo>({
    schoolName: 'TRƯỜNG THCS-THPT ...',
    department: 'Tổ Toán',
    subject: 'TOÁN',
    examType: 'GIỮA KỲ I',
    duration: '45',
    grade: '',
  });

  const [generating, setGenerating] = useState(false);
  const [genStatus, setGenStatus] = useState('');

  // ---- Connect ----
  const handleConnect = useCallback(async () => {
    if (!gasUrl.trim()) return;
    setLoading(true);
    setStatus(null);
    try {
      await api.ping(gasUrl.trim());
      localStorage.setItem('gasUrl', gasUrl.trim());
      const g = await api.getGrades(gasUrl.trim());
      setGrades(g || []);
      setConnected(true);
      setStatus({ type: 'success', text: 'Kết nối thành công!' });
    } catch (e: any) {
      setStatus({ type: 'error', text: 'Lỗi: ' + e.message });
    }
    setLoading(false);
  }, [gasUrl]);

  // ---- Grade change ----
  const handleGradeChange = useCallback(async (grade: string) => {
    setSelectedGrade(grade);
    setTopics([]);
    setSelTopic('');
    setSelType('');
    setSelLevel('');
    setFilterOpts({ types: [], levels: [], counts: {} });
    setQuestionList([]);
    setCheckedIds(new Set());
    setExamInfo(p => ({ ...p, grade }));
    if (!grade) return;
    try {
      const t = await api.getTopics(gasUrl, grade);
      setTopics(t || []);
    } catch (e: any) {
      setStatus({ type: 'error', text: e.message });
    }
  }, [gasUrl]);

  // ---- Topic change ----
  const handleTopicChange = useCallback(async (topic: string) => {
    setSelTopic(topic);
    setSelType('');
    setSelLevel('');
    setFilterOpts({ types: [], levels: [], counts: {} });
    setQuestionList([]);
    setCheckedIds(new Set());
    if (!topic) return;
    try {
      const fo = await api.getFilterOptions(gasUrl, selectedGrade, topic);
      setFilterOpts(fo || { types: [], levels: [], counts: {} });
      if (fo.types?.length) setSelType(fo.types[0]);
      if (fo.levels?.length) setSelLevel(fo.levels[0]);
    } catch (e: any) {
      setStatus({ type: 'error', text: e.message });
    }
  }, [gasUrl, selectedGrade]);

  // ★ Auto-load question list khi đủ 3 filter
  useEffect(() => {
    if (!selTopic || !selType || !selLevel) {
      setQuestionList([]);
      setCheckedIds(new Set());
      return;
    }
    let cancelled = false;
    setLoadingList(true);
    setQuestionList([]);
    setCheckedIds(new Set());
    api.getQuestionsList(gasUrl, selectedGrade, selTopic, selType, selLevel)
      .then(list => {
        if (!cancelled) setQuestionList(list || []);
      })
      .catch(e => {
        if (!cancelled) setStatus({ type: 'error', text: 'Lỗi tải danh sách: ' + e.message });
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false);
      });
    return () => { cancelled = true; };
  }, [gasUrl, selectedGrade, selTopic, selType, selLevel]);

  // ---- Checkbox handlers ----
  const toggleCheck = (examId: string) => {
    setCheckedIds(prev => {
      const next = new Set(prev);
      if (next.has(examId)) next.delete(examId);
      else next.add(examId);
      return next;
    });
  };

  const selectAll = () => setCheckedIds(new Set(questionList.map(q => q.exam_id)));
  const deselectAll = () => setCheckedIds(new Set());

  // ---- Add checked to basket ----
  const handleAddToBasket = () => {
    const toAdd = questionList.filter(q => checkedIds.has(q.exam_id));
    const basketIds = new Set(basket.map(q => q.exam_id));
    const newOnes = toAdd.filter(q => !basketIds.has(q.exam_id));
    if (newOnes.length === 0) {
      setStatus({ type: 'info', text: 'Tất cả câu đã chọn đều đã có trong đề!' });
      return;
    }
    setBasket(prev => [...prev, ...newOnes]);
    setStatus({ type: 'success', text: `Đã thêm ${newOnes.length} câu vào đề!` });
    setCheckedIds(new Set());
  };

  const handleRemoveFromBasket = (examId: string) => {
    setBasket(prev => prev.filter(q => q.exam_id !== examId));
  };

  const handleClearBasket = () => { setBasket([]); };

  // ---- Generate ----
  const handleGenerate = async () => {
    if (basket.length === 0) {
      setStatus({ type: 'error', text: 'Chưa có câu hỏi nào trong đề!' });
      return;
    }
    setGenerating(true);
    setGenStatus('Đang chuẩn bị...');
    try {
      // Sort basket by section order
      const sorted = [...basket].sort((a, b) => {
        const ia = SECTION_ORDER.indexOf(normalizeType(a.question_type));
        const ib = SECTION_ORDER.indexOf(normalizeType(b.question_type));
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });

      // ★ Thu thập TẤT CẢ image IDs:
      //    1. Từ cột image_id (legacy)
      //    2. Từ marker [IMAGE:driveId] trong question_text, options, solution
      const legacyImageIds = sorted.map(q => q.image_id).filter(Boolean);
      const inlineImageIds = collectInlineImageIds(sorted);
      const allImageIds = Array.from(new Set([...legacyImageIds, ...inlineImageIds]));

      let imageDataMap = {};
      if (allImageIds.length > 0) {
        setGenStatus(`Đang tải ${allImageIds.length} hình ảnh...`);
        try {
          imageDataMap = await api.getImagesBase64(gasUrl, allImageIds);
        } catch { /* skip */ }
      }

      const fileName = await generateAndDownload(examInfo, sorted, imageDataMap, setGenStatus);
      setStatus({ type: 'success', text: `Tạo đề thành công! (${basket.length} câu) → ${fileName}` });
    } catch (e: any) {
      setStatus({ type: 'error', text: e.message });
    }
    setGenStatus('');
    setGenerating(false);
  };

  // ---- Summaries ----
  const typeSummary: Record<string, number> = {};
  basket.forEach(q => {
    const n = normalizeType(q.question_type);
    typeSummary[n] = (typeSummary[n] || 0) + 1;
  });

  const availableCount = selType && selLevel ? (filterOpts.counts[`${selType}|||${selLevel}`] || 0) : 0;

  // ============================================================================
  // RENDER
  // ============================================================================
  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 to-slate-50">
      <div className="max-w-4xl mx-auto px-4 py-6">

        {/* Header */}
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-slate-800 flex items-center justify-center gap-2">
            <BookOpen className="w-7 h-7 text-teal-600" /> Tạo Đề Kiểm Tra
          </h1>
          <p className="text-slate-500 text-sm mt-1">Chọn khối → Lọc câu hỏi → Tick chọn → Xuất Word</p>
        </div>

        {/* Status */}
        {status && (
          <div className={`mb-4 p-3 rounded-lg text-sm flex items-start gap-2 ${
            status.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' :
            status.type === 'error' ? 'bg-red-50 text-red-800 border border-red-200' :
            'bg-teal-50 text-teal-800 border border-teal-200'
          }`}>
            {status.type === 'success' ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> :
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />}
            <span>{status.text}</span>
          </div>
        )}

        {/* STEP 0: Connect */}
        {!connected && (
          <Card title="Kết nối" step={0} icon={<Link2 className="w-4 h-4" />}>
            <div className="flex gap-2">
              <input
                className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                placeholder="Dán URL Google Apps Script Web App..."
                value={gasUrl}
                onChange={e => setGasUrl(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleConnect()}
              />
              <button onClick={handleConnect} disabled={loading || !gasUrl.trim()}
                className="px-5 py-2 bg-teal-600 text-white rounded-lg text-sm font-semibold hover:bg-teal-700 disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center gap-2 transition-colors">
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {loading ? 'Kết nối...' : 'Kết nối'}
              </button>
            </div>
          </Card>
        )}

        {connected && (
          <>
            {/* STEP 1: Grade */}
            <Card title="Chọn Khối" step={1}>
              <div className="flex gap-2 flex-wrap">
                {grades.map(g => (
                  <button key={g} onClick={() => handleGradeChange(g)}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                      selectedGrade === g
                        ? 'bg-teal-600 text-white shadow-md'
                        : 'bg-white border border-slate-200 text-slate-700 hover:border-teal-400 hover:text-teal-700'
                    }`}>
                    Khối {g}
                  </button>
                ))}
              </div>
            </Card>

            {/* STEP 2: Browse & Select Questions */}
            {selectedGrade && (
              <Card title="Chọn câu hỏi" step={2} icon={<ListChecks className="w-4 h-4" />}>
                {/* Filter row */}
                <div className="grid grid-cols-3 gap-3 mb-4">
                  <div>
                    <Label>Chủ đề</Label>
                    <Select value={selTopic} onChange={e => handleTopicChange(e.target.value)}>
                      <option value="">-- Chọn --</option>
                      {topics.map(t => <option key={t} value={t}>{t}</option>)}
                    </Select>
                  </div>
                  <div>
                    <Label>Loại câu hỏi</Label>
                    <Select value={selType} onChange={e => { setSelType(e.target.value); setSelLevel(''); }} disabled={!selTopic}>
                      <option value="">-- Chọn --</option>
                      {filterOpts.types.map(t => <option key={t} value={t}>{t}</option>)}
                    </Select>
                  </div>
                  <div>
                    <Label>
                      Mức độ
                      {availableCount > 0 && <span className="ml-1 text-xs bg-teal-50 text-teal-600 px-1.5 py-0.5 rounded font-normal">
                        {availableCount} câu
                      </span>}
                    </Label>
                    <Select value={selLevel} onChange={e => setSelLevel(e.target.value)} disabled={!selTopic || !selType}>
                      <option value="">-- Chọn --</option>
                      {filterOpts.levels.map(l => <option key={l} value={l}>{l}</option>)}
                    </Select>
                  </div>
                </div>

                {/* Question list */}
                {loadingList && (
                  <div className="flex items-center justify-center py-8 text-slate-400 gap-2">
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span className="text-sm">Đang tải danh sách câu hỏi...</span>
                  </div>
                )}

                {!loadingList && questionList.length > 0 && (
                  <>
                    {/* Toolbar */}
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex gap-2">
                        <button onClick={selectAll}
                          className="text-xs px-3 py-1.5 bg-teal-50 text-teal-700 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors font-medium">
                          Chọn tất cả ({questionList.length})
                        </button>
                        <button onClick={deselectAll}
                          className="text-xs px-3 py-1.5 bg-slate-50 text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors font-medium">
                          Bỏ chọn
                        </button>
                      </div>
                      <button
                        onClick={handleAddToBasket}
                        disabled={checkedIds.size === 0}
                        className="px-4 py-1.5 bg-teal-600 text-white rounded-lg text-xs font-semibold hover:bg-teal-700 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors flex items-center gap-1.5">
                        + Thêm {checkedIds.size > 0 ? checkedIds.size : ''} câu vào đề
                      </button>
                    </div>

                    {/* List */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
                      {questionList.map((q, idx) => {
                        const isChecked = checkedIds.has(q.exam_id);
                        const inBasket = basket.some(b => b.exam_id === q.exam_id);
                        return (
                          <label key={q.exam_id}
                            className={`flex items-start gap-3 px-4 py-3 cursor-pointer border-b border-slate-100 last:border-0 transition-colors ${
                              isChecked ? 'bg-teal-50' : inBasket ? 'bg-slate-50 opacity-60' : 'hover:bg-slate-50'
                            }`}>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={inBasket}
                              onChange={() => !inBasket && toggleCheck(q.exam_id)}
                              className="mt-0.5 w-4 h-4 accent-teal-600 shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-0.5">
                                <span className="text-xs font-bold text-slate-400">#{idx + 1}</span>
                                <span className="text-xs text-slate-400 font-mono">{q.exam_id}</span>
                                {inBasket && <span className="text-xs bg-teal-100 text-teal-700 px-1.5 py-0.5 rounded font-semibold">Đã thêm</span>}
                              </div>
                              <p className="text-sm text-slate-700 leading-snug line-clamp-2">
                                {previewText(q.question_text)}
                                {(q.question_text || '').length > 130 && '...'}
                              </p>
                              <div className="flex items-center gap-3 mt-1">
                                <span className={`text-xs font-semibold ${levelColor(q.level)}`}>{q.level}</span>
                                {q.answer_key && (
                                  <span className="text-xs text-slate-400">
                                    Đáp án: <span className="font-bold text-red-500">{q.answer_key}</span>
                                  </span>
                                )}
                                {q.question_text?.includes('[IMAGE:') && (
                                  <span className="text-xs bg-amber-50 text-amber-600 border border-amber-200 px-1.5 py-0.5 rounded">📷 Có hình</span>
                                )}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </>
                )}

                {!loadingList && selTopic && selType && selLevel && questionList.length === 0 && (
                  <div className="text-center py-8 text-slate-400 text-sm">
                    Không có câu hỏi nào khớp với bộ lọc đã chọn.
                  </div>
                )}

                {!selTopic && (
                  <div className="text-center py-6 text-slate-300 text-sm">
                    Chọn chủ đề → loại → mức độ để xem danh sách câu hỏi.
                  </div>
                )}
              </Card>
            )}

            {/* STEP 3: Basket */}
            {basket.length > 0 && (
              <Card title={`Đề đã chọn (${basket.length} câu)`} step={3}>
                {/* Summary badges */}
                <div className="flex gap-2 flex-wrap mb-3">
                  <SummaryBadge num={basket.length} label="Tổng câu" highlight />
                  {Object.entries(typeSummary).map(([type, count]) => (
                    <SummaryBadge key={type} num={count} label={type} />
                  ))}
                </div>

                {/* Expand/collapse toggle */}
                <button
                  onClick={() => setBasketExpanded(e => !e)}
                  className="flex items-center gap-1 text-xs text-slate-500 hover:text-teal-600 mb-2 transition-colors">
                  {basketExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {basketExpanded ? 'Thu gọn' : 'Xem danh sách'}
                </button>

                {basketExpanded && (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-teal-50">
                          <th className="text-left px-3 py-2.5 font-semibold text-teal-800 w-8">#</th>
                          <th className="text-left px-3 py-2.5 font-semibold text-teal-800">ID</th>
                          <th className="text-left px-3 py-2.5 font-semibold text-teal-800">Câu hỏi</th>
                          <th className="text-left px-3 py-2.5 font-semibold text-teal-800">Loại</th>
                          <th className="text-left px-3 py-2.5 font-semibold text-teal-800">Mức độ</th>
                          <th className="px-3 py-2.5 w-8"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {basket.map((q, idx) => (
                          <tr key={q.exam_id} className="border-t border-slate-100 hover:bg-teal-50/30 transition-colors">
                            <td className="px-3 py-2 text-slate-400 text-xs">{idx + 1}</td>
                            <td className="px-3 py-2 text-slate-400 text-xs font-mono">{q.exam_id}</td>
                            <td className="px-3 py-2 text-slate-700 max-w-xs">
                              <span className="line-clamp-2 text-xs leading-relaxed">
                                {previewText(q.question_text, 80)}
                                {q.question_text?.includes('[IMAGE:') && ' 📷'}
                              </span>
                            </td>
                            <td className="px-3 py-2">
                              <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${typeColor(q.question_type)}`}>
                                {q.question_type}
                              </span>
                            </td>
                            <td className={`px-3 py-2 text-xs font-medium ${levelColor(q.level)}`}>{q.level}</td>
                            <td className="px-3 py-2">
                              <button onClick={() => handleRemoveFromBasket(q.exam_id)}
                                className="p-1 text-red-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="mt-2 flex justify-end">
                  <button onClick={handleClearBasket}
                    className="text-xs text-red-400 hover:text-red-600 transition-colors">
                    Xóa toàn bộ đề
                  </button>
                </div>
              </Card>
            )}

            {/* STEP 4: Exam Info & Export */}
            {basket.length > 0 && (
              <Card title="Thông tin đề & Xuất file" step={4} icon={<Settings2 className="w-4 h-4" />}>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5">
                  <Field label="Trường" value={examInfo.schoolName} onChange={v => setExamInfo(p => ({ ...p, schoolName: v }))} />
                  <Field label="Tổ / Nhóm" value={examInfo.department} onChange={v => setExamInfo(p => ({ ...p, department: v }))} />
                  <Field label="Môn" value={examInfo.subject} onChange={v => setExamInfo(p => ({ ...p, subject: v }))} />
                  <Field label="Loại đề" value={examInfo.examType} onChange={v => setExamInfo(p => ({ ...p, examType: v }))} placeholder="Giữa kỳ I, Cuối kỳ II..." />
                  <Field label="Thời gian (phút)" value={examInfo.duration} onChange={v => setExamInfo(p => ({ ...p, duration: v }))} type="number" />
                  <Field label="Khối" value={examInfo.grade} disabled />
                </div>

                <div className="text-center">
                  <button onClick={handleGenerate} disabled={generating}
                    className="px-8 py-3 bg-teal-600 text-white rounded-xl font-bold text-base hover:bg-teal-700 disabled:bg-slate-300 disabled:cursor-not-allowed flex items-center justify-center gap-2 mx-auto shadow-lg hover:shadow-xl transition-all">
                    {generating ? (
                      <><Loader2 className="w-5 h-5 animate-spin" /> {genStatus}</>
                    ) : (
                      <><FileDown className="w-5 h-5" /> Xuất Đề Word + Đáp Án</>
                    )}
                  </button>
                </div>
              </Card>
            )}

            {/* Disconnect */}
            <div className="text-center py-3">
              <button onClick={() => { setConnected(false); setBasket([]); setSelectedGrade(''); }}
                className="text-sm text-slate-400 hover:text-teal-600 transition-colors">
                Đổi URL kết nối
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// SUB-COMPONENTS
// ============================================================================
function Card({ title, step, icon, children }: {
  title: string; step: number; icon?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl p-5 mb-4 shadow-sm border border-slate-100">
      <h2 className="text-base font-bold text-slate-700 mb-4 flex items-center gap-2">
        <span className="w-7 h-7 bg-teal-600 text-white rounded-full flex items-center justify-center text-xs font-bold">{step}</span>
        {icon}
        {title}
      </h2>
      {children}
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <label className="block text-xs font-semibold text-slate-500 mb-1">{children}</label>;
}

function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props}
      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-50 bg-white"
    />
  );
}

function Field({ label, value, onChange, disabled, type = 'text', placeholder }: {
  label: string; value: string; onChange?: (v: string) => void; disabled?: boolean; type?: string; placeholder?: string;
}) {
  return (
    <div>
      <Label>{label}</Label>
      <input type={type} value={value} placeholder={placeholder} disabled={disabled}
        onChange={e => onChange?.(e.target.value)}
        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100"
      />
    </div>
  );
}

function SummaryBadge({ num, label, highlight }: { num: number; label: string; highlight?: boolean }) {
  return (
    <div className={`rounded-lg px-4 py-2 text-center flex-1 min-w-[100px] ${highlight ? 'bg-teal-50 border border-teal-200' : 'bg-slate-50'}`}>
      <div className={`text-xl font-bold ${highlight ? 'text-teal-700' : 'text-slate-700'}`}>{num}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}
