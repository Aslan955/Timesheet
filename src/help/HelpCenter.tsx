/**
 * HelpCenter — nút "Hướng dẫn sử dụng" trên thanh đầu trang, theo màn đang mở.
 *  - Bấm ⇒ cửa sổ "Hướng dẫn sử dụng — <tên màn>": danh sách file hướng dẫn của màn đó (bên trái) + xem file (bên phải):
 *      Word (.docx) hiện ngay trên màn · PDF · video (.mp4, kèm phụ đề .srt nếu có) · ảnh; loại khác ⇒ tải về.
 *  - "Tải file hướng dẫn lên": thêm file cho màn đang mở (PDF, Word, video, ảnh, Excel, PowerPoint — tối đa 200 MB / file).
 *    File lưu trong trình duyệt (IndexedDB) nên mở lại vẫn còn; xoá được file đã tải lên.
 *  - File có sẵn: lấy từ thư mục HDSD của dự án (Báo cáo hiệu quả dự án, Danh sách dự án).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, BookOpen, Download, FileText, FileVideo, Image as ImageIcon, Loader2, Trash2, UploadCloud, X } from 'lucide-react';
import { docxToHtml } from './docxToHtml';
import urlBcDocx from '../../HDSD/HDSD_Bao_cao_hieu_qua_du_an.docx?url';
import urlBcMp4 from '../../HDSD/HDSD_Bao_cao_hieu_qua_du_an.mp4?url';
import urlBcSrt from '../../HDSD/HDSD_Bao_cao_hieu_qua_du_an.srt?url';
import urlDaDocx from '../../HDSD/HDSD_Man_hinh_Du_an.docx?url';
import urlDaMp4 from '../../HDSD/HDSD_Man_hinh_Du_an.mp4?url';
import urlDaSrt from '../../HDSD/HDSD_Man_hinh_Du_an.srt?url';
import urlPqDocx from '../../HDSD/Phan_quyen_vai_tro_QTDA_TaiChinh.docx?url';

type Kind = 'docx' | 'pdf' | 'video' | 'image' | 'other';
interface HelpFile {
  id: string;
  screen: string;
  name: string;
  kind: Kind;
  size?: number;
  at?: string;
  /** File có sẵn (thư mục HDSD) */
  url?: string;
  subtitle?: string;
  /** File tải lên (IndexedDB) */
  blob?: Blob;
  builtIn?: boolean;
}

const kindOf = (name: string, type = ''): Kind => {
  const ext = name.split('.').pop()!.toLowerCase();
  if (ext === 'docx') return 'docx';
  if (ext === 'pdf' || type === 'application/pdf') return 'pdf';
  if (/^(mp4|webm|mov|m4v|ogg)$/.test(ext) || type.startsWith('video/')) return 'video';
  if (/^(png|jpe?g|gif|webp|bmp|svg)$/.test(ext) || type.startsWith('image/')) return 'image';
  return 'other';
};
const ACCEPT = '.pdf,.docx,.doc,.mp4,.webm,.mov,.png,.jpg,.jpeg,.gif,.webp,.xlsx,.xls,.pptx,.ppt,.txt';
const MAX = 200 * 1024 * 1024;
const fmtSize = (n?: number) => (n == null ? '' : n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** File hướng dẫn có sẵn theo màn (thư mục HDSD). */
const PQ: Omit<HelpFile, 'id' | 'screen'> = { name: 'Phân quyền vai trò — Quản trị dự án & Tài chính.docx', kind: 'docx', url: urlPqDocx, builtIn: true };
const BUILT_IN: Record<string, Omit<HelpFile, 'id' | 'screen'>[]> = {
  'Báo cáo hiệu quả dự án': [
    { name: 'HDSD Báo cáo hiệu quả dự án.docx', kind: 'docx', url: urlBcDocx, builtIn: true },
    { name: 'Video HDSD Báo cáo hiệu quả dự án.mp4', kind: 'video', url: urlBcMp4, subtitle: urlBcSrt, builtIn: true },
    PQ,
  ],
  'Danh sách dự án': [
    { name: 'HDSD Màn hình Dự án.docx', kind: 'docx', url: urlDaDocx, builtIn: true },
    { name: 'Video HDSD Màn hình Dự án.mp4', kind: 'video', url: urlDaMp4, subtitle: urlDaSrt, builtIn: true },
    PQ,
  ],
};

// ---------- IndexedDB: file hướng dẫn tải lên ----------
const DB = 'imis-help';
const STORE = 'files';
const openDb = () =>
  new Promise<IDBDatabase>((ok, fail) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('screen', 'screen');
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
const tx = async <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
  const db = await openDb();
  return new Promise<T>((ok, fail) => {
    const r = fn(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
};
const listUploads = async (screen: string): Promise<HelpFile[]> => {
  try {
    return ((await tx('readonly', (s) => s.index('screen').getAll(screen))) as HelpFile[]).sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  } catch {
    return [];
  }
};
const countUploads = async (): Promise<Record<string, number>> => {
  try {
    const all = (await tx('readonly', (s) => s.getAll())) as HelpFile[];
    return all.reduce<Record<string, number>>((m, f) => ((m[f.screen] = (m[f.screen] || 0) + 1), m), {});
  } catch {
    return {};
  }
};

/** SRT ⇒ WebVTT (thẻ <track> của trình duyệt chỉ đọc VTT). */
const srtToVtt = (srt: string) => 'WEBVTT\n\n' + srt.replace(/\r/g, '').replace(/(\d\d:\d\d:\d\d),(\d\d\d)/g, '$1.$2');

// ---------- Xem 1 file ----------
const Viewer: React.FC<{ f: HelpFile }> = ({ f }) => {
  const [html, setHtml] = useState('');
  const [src, setSrc] = useState('');
  const [track, setTrack] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let alive = true;
    const made: string[] = [];
    setHtml('');
    setErr('');
    setTrack('');
    const url = f.blob ? URL.createObjectURL(f.blob) : f.url || '';
    if (f.blob) made.push(url);
    setSrc(url);
    if (f.kind === 'docx') {
      setLoading(true);
      (f.blob ? f.blob.arrayBuffer() : fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`)))))
        .then((buf) => {
          if (!alive) return;
          const out = docxToHtml(buf);
          made.push(...out.urls);
          setHtml(out.html);
        })
        .catch(() => alive && setErr('Không mở được file Word này trên màn hình — bấm "Tải về" để mở bằng Word.'))
        .finally(() => alive && setLoading(false));
    }
    if (f.kind === 'video' && f.subtitle)
      fetch(f.subtitle)
        .then((r) => r.text())
        .then((t) => {
          if (!alive) return;
          const v = URL.createObjectURL(new Blob([srtToVtt(t)], { type: 'text/vtt' }));
          made.push(v);
          setTrack(v);
        })
        .catch(() => {});
    return () => {
      alive = false;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [f]);

  if (loading)
    return (
      <div className="h-full flex items-center justify-center gap-2 text-slate-500 text-[13px]">
        <Loader2 size={16} className="animate-spin" /> Đang mở {f.name}…
      </div>
    );
  if (err)
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 text-[13px] text-rose-700">
        <span className="flex items-center gap-1.5">
          <AlertCircle size={15} /> {err}
        </span>
        <DownloadBtn f={f} src={src} />
      </div>
    );
  if (f.kind === 'docx') return <div className="hd-doc px-8 py-6 bg-white" dangerouslySetInnerHTML={{ __html: html }} data-testid="help-docx" />;
  if (f.kind === 'pdf') return <iframe title={f.name} src={src} className="w-full h-full border-0 bg-white" data-testid="help-pdf" />;
  if (f.kind === 'image')
    return (
      <div className="p-4 flex justify-center">
        <img src={src} alt={f.name} className="max-w-full h-auto shadow" />
      </div>
    );
  if (f.kind === 'video')
    return (
      <div className="h-full flex items-center justify-center bg-black p-2">
        <video
          key={src}
          src={src}
          controls
          className="max-w-full max-h-full"
          onError={() => setErr('Không phát được video trên bản này (file video lớn chỉ có ở bản chạy trên máy) — bấm "Tải về" hoặc mở thư mục HDSD.')}
          data-testid="help-video"
        >
          {track && <track kind="subtitles" src={track} srcLang="vi" label="Tiếng Việt" default />}
        </video>
      </div>
    );
  return (
    <div className="h-full flex flex-col items-center justify-center gap-3 text-[13px] text-slate-600">
      <span>Loại file này không xem trực tiếp được trên màn hình.</span>
      <DownloadBtn f={f} src={src} />
    </div>
  );
};

const DownloadBtn: React.FC<{ f: HelpFile; src: string }> = ({ f, src }) => (
  <a href={src} download={f.name} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[3px] border border-slate-300 bg-white text-[12px] font-semibold text-slate-700 hover:bg-slate-50">
    <Download size={14} /> Tải về
  </a>
);

const iconOf = (k: Kind) => (k === 'video' ? FileVideo : k === 'image' ? ImageIcon : FileText);

// ---------- Cửa sổ hướng dẫn ----------
const HelpModal: React.FC<{ screen: string; onClose: () => void; onChanged: () => void }> = ({ screen, onClose, onChanged }) => {
  const builtIn = useMemo<HelpFile[]>(() => (BUILT_IN[screen] || []).map((f, i) => ({ ...f, id: `B-${screen}-${i}`, screen })), [screen]);
  const [uploads, setUploads] = useState<HelpFile[]>([]);
  const [selId, setSelId] = useState('');
  const [msg, setMsg] = useState('');
  const [confirmDel, setConfirmDel] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const reload = () => listUploads(screen).then(setUploads);
  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);
  const all = [...uploads, ...builtIn];
  const sel = all.find((f) => f.id === selId) || all[0];
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    const bad: string[] = [];
    let first = '';
    for (const file of Array.from(files)) {
      if (file.size > MAX) {
        bad.push(`${file.name} (quá 200 MB)`);
        continue;
      }
      const f: HelpFile = { id: `U-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, screen, name: file.name, kind: kindOf(file.name, file.type), size: file.size, at: new Date().toISOString(), blob: file };
      try {
        await tx('readwrite', (s) => s.put(f));
        first = first || f.id;
      } catch {
        bad.push(`${file.name} (trình duyệt không cho lưu)`);
      }
    }
    await reload();
    onChanged();
    if (first) setSelId(first);
    setMsg(bad.length ? `Không tải lên được: ${bad.join(', ')}` : `Đã tải lên ${files.length} file hướng dẫn cho màn "${screen}".`);
  };
  const remove = async (id: string) => {
    try {
      await tx('readwrite', (s) => s.delete(id));
    } catch {
      /* bỏ qua */
    }
    setConfirmDel('');
    if (selId === id) setSelId('');
    await reload();
    onChanged();
    setMsg('Đã xoá file hướng dẫn.');
  };

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center p-4" data-testid="help-modal">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-[4px] shadow-2xl w-full max-w-[1280px] h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#1e3a5f] text-white">
          <div className="min-w-0">
            <h3 className="text-[14px] font-bold flex items-center gap-2">
              <BookOpen size={16} /> Hướng dẫn sử dụng — {screen}
            </h3>
            <p className="text-[11px] text-slate-300">Chọn file bên trái để xem · Word, PDF, video, ảnh xem ngay trên màn; loại khác tải về</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-white/10 cursor-pointer" title="Đóng">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 min-h-0 flex">
          <aside className="w-[300px] shrink-0 border-r border-slate-200 bg-slate-50 flex flex-col">
            <div className="p-3 border-b border-slate-200">
              <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => (void add(e.target.files), (e.target.value = ''))} data-testid="help-file-input" />
              <button
                type="button"
                onClick={() => input.current?.click()}
                className="w-full inline-flex items-center justify-center gap-1.5 h-8 rounded-[3px] bg-[#1f5fa8] text-white text-[12px] font-semibold hover:bg-[#184d8a] cursor-pointer"
                data-testid="help-upload"
              >
                <UploadCloud size={14} /> Tải file hướng dẫn lên
              </button>
              <p className="mt-1.5 text-[11px] text-slate-500">PDF, Word, video, ảnh, Excel, PowerPoint · tối đa 200 MB / file · lưu cho màn "{screen}".</p>
              {msg && <p className="mt-1.5 text-[11.5px] font-semibold text-emerald-700">{msg}</p>}
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1" data-testid="help-list">
              {!all.length && <p className="px-2 py-6 text-center text-[12px] text-slate-400">Màn này chưa có file hướng dẫn. Bấm "Tải file hướng dẫn lên" để thêm.</p>}
              {all.map((f) => {
                const Icon = iconOf(f.kind);
                const on = sel?.id === f.id;
                return (
                  <div
                    key={f.id}
                    onClick={() => setSelId(f.id)}
                    className={`group flex items-start gap-2 px-2 py-1.5 rounded-[3px] border cursor-pointer ${on ? 'bg-white border-[#1f5fa8] shadow-sm' : 'border-transparent hover:bg-white hover:border-slate-200'}`}
                  >
                    <Icon size={15} className={`mt-0.5 shrink-0 ${on ? 'text-[#1f5fa8]' : 'text-slate-500'}`} />
                    <div className="min-w-0 flex-1">
                      <div className={`text-[12.5px] leading-snug break-words ${on ? 'font-semibold text-[#1e3a5f]' : 'text-slate-700'}`}>{f.name}</div>
                      <div className="text-[11px] text-slate-400">{f.builtIn ? 'Có sẵn (thư mục HDSD)' : `Tải lên ${new Date(f.at!).toLocaleDateString('vi-VN')} · ${fmtSize(f.size)}`}</div>
                    </div>
                    {!f.builtIn &&
                      (confirmDel === f.id ? (
                        <span className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                          <button type="button" onClick={() => void remove(f.id)} className="px-1.5 h-6 rounded-[3px] bg-rose-600 text-white text-[11px] font-semibold cursor-pointer">
                            Xoá
                          </button>
                          <button type="button" onClick={() => setConfirmDel('')} className="px-1.5 h-6 rounded-[3px] border border-slate-300 text-[11px] cursor-pointer">
                            Không
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          title="Xoá file này"
                          onClick={(e) => (e.stopPropagation(), setConfirmDel(f.id))}
                          className="p-1 rounded text-slate-300 hover:text-rose-600 hover:bg-rose-50 opacity-0 group-hover:opacity-100 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      ))}
                  </div>
                );
              })}
            </div>
          </aside>
          <section className="flex-1 min-w-0 flex flex-col bg-slate-100">
            {sel ? (
              <>
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-200 bg-white">
                  <span className="text-[12.5px] font-semibold text-slate-700 truncate">{sel.name}</span>
                  <a
                    href={sel.blob ? undefined : sel.url}
                    onClick={(e) => {
                      if (!sel.blob) return;
                      e.preventDefault();
                      const u = URL.createObjectURL(sel.blob);
                      const a = document.createElement('a');
                      a.href = u;
                      a.download = sel.name;
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(u), 1000);
                    }}
                    download={sel.name}
                    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[3px] border border-slate-300 text-[12px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Download size={13} /> Tải về
                  </a>
                </div>
                <div className="flex-1 min-h-0 overflow-auto">
                  <Viewer key={sel.id} f={sel} />
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-[13px] text-slate-400">Chưa có file hướng dẫn cho màn này.</div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

/** Nút "Hướng dẫn sử dụng" trên thanh đầu trang — mở hướng dẫn của màn đang mở. */
export const HelpButton: React.FC<{ screen?: string }> = ({ screen = '' }) => {
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const refresh = () => countUploads().then(setCounts);
  useEffect(() => {
    void refresh();
  }, []);
  const n = (BUILT_IN[screen]?.length || 0) + (counts[screen] || 0);
  if (!screen) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={`Xem hướng dẫn sử dụng màn "${screen}"`}
        className="inline-flex items-center gap-1.5 h-8 px-2 sm:px-3 rounded-md border border-[#1f5fa8]/30 bg-[#eaf2fc] text-[#1f5fa8] text-[12.5px] font-semibold hover:bg-[#dbe9fa] cursor-pointer"
        data-testid="help-button"
      >
        <BookOpen size={15} /> <span className="hidden sm:inline">Hướng dẫn sử dụng</span>
        {n > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#1f5fa8] text-white text-[10.5px] leading-[18px] text-center">{n}</span>}
      </button>
      {open && <HelpModal screen={screen} onClose={() => setOpen(false)} onChanged={refresh} />}
    </>
  );
};
