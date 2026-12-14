import { useEffect, useState, type ChangeEvent } from 'react';
import { Download, Upload, X } from 'lucide-react';
import { parseCsvText } from '../utils/exports';

export type CsvImportType = 'courses' | 'rooms' | 'timeslots' | 'enrollments';

interface CsvImportModalProps {
  open: boolean;
  initialType: CsvImportType;
  onClose: () => void;
  onImport: (type: CsvImportType, rows: Record<string, string>[]) => Promise<number>;
}

const SAMPLE_TEMPLATES: Record<CsvImportType, { headers: string; sample: string }> = {
  courses: {
    headers: 'code,title,department,campus,instructor,enrolled_count,duration_minutes',
    sample:
      'code,title,department,campus,instructor,enrolled_count,duration_minutes\nCS-480,Compiler Construction,Computer Science,Technology Campus,Dr. Alan Turing,48,150\nMATH-415,Topology & Geometry,Mathematics,Science Campus,Dr. Emmy Noether,32,150',
  },
  rooms: {
    headers: 'name,building,campus,capacity,has_computers',
    sample:
      'name,building,campus,capacity,has_computers\nEngineering Hall 401,Turing Wing,Technology Campus,140,false\nAlgorithms Lab B,Turing Wing,Technology Campus,60,true',
  },
  timeslots: {
    headers: 'date,start_time,end_time,label,day_index',
    sample:
      'date,start_time,end_time,label,day_index\n2026-12-21,09:00,11:30,Mon Dec 21 · 09:00–11:30,6\n2026-12-21,13:00,15:30,Mon Dec 21 · 13:00–15:30,6',
  },
  enrollments: {
    headers: 'student_number,full_name,course_code,major',
    sample:
      'student_number,full_name,course_code,major\nSTU-2026-001,Aarav Patel,CS-445,Computer Science\nSTU-2026-999,Jordan Mercer,CS-101,Computer Science',
  },
};

export function CsvImportModal({ open, initialType, onClose, onImport }: CsvImportModalProps) {
  const [importType, setImportType] = useState<CsvImportType>(initialType);
  const [csvText, setCsvText] = useState(SAMPLE_TEMPLATES[initialType].sample);
  const [status, setStatus] = useState<{ kind: 'idle' | 'error' | 'success'; text: string }>({
    kind: 'idle',
    text: '',
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setImportType(initialType);
      setCsvText(SAMPLE_TEMPLATES[initialType].sample);
      setStatus({ kind: 'idle', text: '' });
    }
  }, [open, initialType]);

  if (!open) return null;

  const handleTypeChange = (next: CsvImportType) => {
    setImportType(next);
    setCsvText(SAMPLE_TEMPLATES[next].sample);
    setStatus({ kind: 'idle', text: '' });
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
        setStatus({ kind: 'idle', text: `Loaded ${file.name}` });
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_TEMPLATES[importType].sample], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `examflow-${importType}-template.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSubmit = async () => {
    const parsed = parseCsvText(csvText);
    if (parsed.length === 0) {
      setStatus({ kind: 'error', text: 'No valid CSV rows found. Include a header row and data rows.' });
      return;
    }
    setBusy(true);
    setStatus({ kind: 'idle', text: '' });
    try {
      const count = await onImport(importType, parsed);
      setStatus({ kind: 'success', text: `Imported ${count} record${count === 1 ? '' : 's'} successfully.` });
    } catch (err) {
      setStatus({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to import CSV rows.',
      });
    } finally {
      setBusy(false);
    }
  };

  const previewRows = parseCsvText(csvText);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bulk CSV Import"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[#C3D2EC] bg-[#EFF4FD] p-6 shadow-2xl dark:border-slate-700/80 dark:bg-[#111827]/95 dark:backdrop-blur-md">
        <div className="flex items-center justify-between border-b border-[#C3D2EC] pb-4 dark:border-slate-800">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Bulk CSV Import
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Upload a CSV file or paste rows below to upsert university records.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-xl p-1.5 text-slate-500 hover:bg-[#E2EAF9] hover:text-slate-800 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Entity Selector */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 rounded-xl border border-[#B8C7E8] bg-[#D7E2F7] p-1 dark:border-slate-700/80 dark:bg-slate-800/80">
            {(['courses', 'rooms', 'timeslots', 'enrollments'] as CsvImportType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => handleTypeChange(t)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize whitespace-nowrap cursor-pointer transition-colors ${
                  importType === t
                    ? 'bg-[#4F46E5] text-white shadow-xs dark:bg-[#1E293B] dark:text-[#38BDF8]'
                    : 'text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadSample}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] whitespace-nowrap cursor-pointer dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Template
            </button>
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] whitespace-nowrap cursor-pointer dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800">
              <Upload className="h-3.5 w-3.5" />
              Choose File
              <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
        </div>

        <p className="mt-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
          Expected columns: {SAMPLE_TEMPLATES[importType].headers}
        </p>

        <textarea
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          rows={7}
          spellCheck={false}
          className="font-mono mt-2 w-full rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] p-3 text-xs text-slate-800 focus:border-[#4F46E5] focus:outline-none dark:border-slate-700 dark:bg-[#090D16] dark:text-slate-200 dark:focus:border-[#6366F1]"
        />

        <div className="mt-3 flex items-center justify-between text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            Detected rows: <strong className="font-mono tabular-nums">{previewRows.length}</strong>
          </span>
          {status.text && (
            <span
              className={
                status.kind === 'error'
                  ? 'font-medium text-[#EF4444]'
                  : status.kind === 'success'
                    ? 'font-medium text-[#10B981]'
                    : 'text-slate-500 dark:text-slate-400'
              }
            >
              {status.text}
            </span>
          )}
        </div>

        <div className="mt-5 flex items-center justify-end gap-3 border-t border-[#C3D2EC] pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#B8C7E8] bg-[#E2EAF9] px-4 py-2 text-xs font-medium text-slate-700 hover:bg-[#D7E2F7] cursor-pointer dark:border-slate-700 dark:bg-transparent dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={busy || previewRows.length === 0}
            className="rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer dark:from-[#6366F1] dark:to-[#0EA5E9]"
          >
            {busy ? 'Importing...' : `Import ${previewRows.length} Rows`}
          </button>
        </div>
      </div>
    </div>
  );
}
