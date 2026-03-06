import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Upload,
  Image as ImageIcon,
  X,
  ArrowRight,
  Download,
  CheckCircle2,
  Loader2,
  Settings2,
  Maximize2,
  Trash2,
} from 'lucide-react';
import { cn } from './lib/utils';

type FileStatus = 'idle' | 'processing' | 'completed' | 'error';
type TargetFormat = 'webp' | 'jpeg' | 'png' | 'heic' | 'avif';
type ToastState = { message: string; type: 'success' | 'error' } | null;

type ConversionCapabilities = {
  formats: Record<TargetFormat, boolean>;
};

interface ImageFile {
  id: string;
  file: File;
  preview: string;
  status: FileStatus;
  progress: number;
  targetFormat: TargetFormat;
  convertedUrl?: string;
  originalSize: number;
  convertedSize?: number;
}

const ALL_TARGET_FORMATS: TargetFormat[] = ['webp', 'jpeg', 'png', 'heic', 'avif'];
const SUPPORTED_EXTENSIONS = ['PNG', 'JPG', 'WEBP', 'HEIC', 'AVIF'];
const INPUT_ACCEPT = 'image/png,image/jpeg,image/webp,image/heic,image/heif,image/avif,.heic,.heif,.avif';
const DEFAULT_CAPABILITIES: ConversionCapabilities = {
  formats: { jpeg: true, png: true, webp: true, heic: false, avif: false },
};

function isSupportedImage(file: File) {
  const byMime = file.type.startsWith('image/');
  const byExt = /\.(png|jpe?g|webp|heic|heif|avif)$/i.test(file.name);
  return byMime || byExt;
}

function revokeFileUrls(file: ImageFile) {
  URL.revokeObjectURL(file.preview);
  if (file.convertedUrl) URL.revokeObjectURL(file.convertedUrl);
}

function normalizeTargetFormat(value: unknown): TargetFormat | null {
  if (typeof value !== 'string') return null;
  const lower = value.toLowerCase();
  if (lower === 'jpg' || lower === 'jpeg') return 'jpeg';
  if (lower === 'png') return 'png';
  if (lower === 'webp') return 'webp';
  if (lower === 'heic' || lower === 'heif') return 'heic';
  if (lower === 'avif') return 'avif';
  return null;
}

export default function App() {
  const [files, setFiles] = useState<ImageFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);
  const [capabilities, setCapabilities] = useState<ConversionCapabilities>(DEFAULT_CAPABILITIES);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<ImageFile[]>([]);

  const isFormatEnabled = (format: TargetFormat) => capabilities.formats[format];
  const displayFormats = useMemo(
    () =>
      ALL_TARGET_FORMATS.filter(format => {
        if (format === 'heic') return capabilities.formats.heic;
        if (format === 'avif') return capabilities.formats.avif;
        return true;
      }),
    [capabilities.formats.heic, capabilities.formats.avif]
  );

  const resolveTargetFormat = (format: TargetFormat): TargetFormat => {
    if (format === 'heic' && !capabilities.formats.heic) {
      return capabilities.formats.avif ? 'avif' : 'webp';
    }
    if (format === 'avif' && !capabilities.formats.avif) {
      return 'webp';
    }
    return format;
  };

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(() => {
    return () => {
      filesRef.current.forEach(revokeFileUrls);
    };
  }, []);

  useEffect(() => {
    const fetchCapabilities = async () => {
      try {
        const response = await fetch('/api/capabilities');
        if (!response.ok) return;
        const data = (await response.json()) as Partial<ConversionCapabilities>;
        if (!data.formats) return;
        setCapabilities({
          formats: {
            jpeg: Boolean(data.formats.jpeg),
            png: Boolean(data.formats.png),
            webp: Boolean(data.formats.webp),
            heic: Boolean(data.formats.heic),
            avif: Boolean(data.formats.avif),
          },
        });
      } catch {

      }
    };

    void fetchCapabilities();
  }, []);

  useEffect(() => {
    setFiles(prev =>
      prev.map(file => {
        const resolved = resolveTargetFormat(file.targetFormat);
        return resolved === file.targetFormat ? file : { ...file, targetFormat: resolved };
      })
    );
  }, [capabilities]);

  const updateFileById = (id: string, updater: (file: ImageFile) => ImageFile) => {
    setFiles(prev => prev.map(file => (file.id === id ? updater(file) : file)));
  };

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  };

  const addFiles = (newFiles: FileList | File[]) => {
    const validFiles = Array.from(newFiles).filter(isSupportedImage);

    if (validFiles.length === 0) {
      showToast('Envie arquivos de imagem validos.', 'error');
      return;
    }

    const mappedFiles: ImageFile[] = validFiles.map(file => ({
      id: Math.random().toString(36).substring(7),
      file,
      preview: URL.createObjectURL(file),
      status: 'idle',
      progress: 0,
      targetFormat: 'webp',
      originalSize: file.size,
    }));

    setFiles(prev => [...prev, ...mappedFiles]);
  };

  const removeFile = (id: string) => {
    setFiles(prev => {
      const fileToRemove = prev.find(file => file.id === id);
      if (fileToRemove) revokeFileUrls(fileToRemove);
      return prev.filter(file => file.id !== id);
    });
  };

  const clearAll = () => {
    files.forEach(revokeFileUrls);
    setFiles([]);
    showToast('Todos os arquivos foram removidos.');
  };

  const convertImage = async (imageFile: ImageFile) => {
    updateFileById(imageFile.id, file => ({ ...file, status: 'processing', progress: 0 }));

    let progress = 0;
    const progressTimer = setInterval(() => {
      progress = Math.min(progress + 7, 90);
      updateFileById(imageFile.id, file => ({ ...file, progress }));
    }, 100);

    const requestConvert = async (targetFormat: TargetFormat) => {
      const formData = new FormData();
      formData.append('file', imageFile.file);
      formData.append('targetFormat', targetFormat);
      formData.append('quality', '82');
      return fetch('/api/convert', {
        method: 'POST',
        body: formData,
      });
    };

    try {
      let usedTargetFormat = resolveTargetFormat(imageFile.targetFormat);
      if (usedTargetFormat !== imageFile.targetFormat) {
        updateFileById(imageFile.id, file => ({ ...file, targetFormat: usedTargetFormat }));
      }

      let response = await requestConvert(usedTargetFormat);
      if (!response.ok) {
        const responseBody = await response.json().catch(() => null);
        const fallbackFormat = normalizeTargetFormat(responseBody?.fallbackFormat);
        const canFallback = fallbackFormat ? isFormatEnabled(fallbackFormat) : false;

        if (canFallback && fallbackFormat !== usedTargetFormat) {
          usedTargetFormat = fallbackFormat;
          response = await requestConvert(usedTargetFormat);
          if (response.ok) {
            showToast(`HEIC indisponivel neste servidor. Conversao feita em ${usedTargetFormat.toUpperCase()}.`);
            updateFileById(imageFile.id, file => ({ ...file, targetFormat: usedTargetFormat }));
          }
        }

        if (!response.ok) {
          const retryBody = await response.json().catch(() => null);
          const errorMessage = retryBody?.error || responseBody?.error || 'Falha ao converter no servidor.';
          throw new Error(errorMessage);
        }
      }

      const blob = await response.blob();
      const convertedUrl = URL.createObjectURL(blob);

      updateFileById(imageFile.id, file => {
        if (file.convertedUrl) URL.revokeObjectURL(file.convertedUrl);
        return {
          ...file,
          targetFormat: usedTargetFormat,
          status: 'completed',
          progress: 100,
          convertedUrl,
          convertedSize: blob.size,
        };
      });

      showToast(`${imageFile.file.name} convertido com sucesso!`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Falha na conversao.';
      updateFileById(imageFile.id, file => ({ ...file, status: 'error', progress: 0 }));
      showToast(message, 'error');
    } finally {
      clearInterval(progressTimer);
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
  };

  return (
    <div className="min-h-screen bg-brand-bg text-brand-primary p-4 md:p-8 selection:bg-brand-accent/30">
      <header className="max-w-5xl mx-auto mb-12 flex items-center">
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="flex items-center gap-3"
        >
          <div className="w-10 h-10 bg-brand-accent rounded-xl flex items-center justify-center shadow-lg shadow-brand-accent/20">
            <ImageIcon className="text-white w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">PixelShift</h1>
            <p className="text-xs text-brand-secondary font-mono uppercase tracking-widest">Conversor de Imagem v1.0</p>
          </div>
        </motion.div>

      </header>

      <main className="max-w-5xl mx-auto space-y-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          onDragOver={e => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={e => {
            e.preventDefault();
            setIsDragging(false);
            addFiles(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            'relative group cursor-pointer overflow-hidden',
            'border-2 border-dashed border-brand-border rounded-3xl p-12 md:p-20',
            'flex flex-col items-center justify-center gap-6 text-center',
            'transition-all duration-500 ease-out',
            isDragging
              ? 'border-brand-accent bg-brand-accent/5 scale-[0.99]'
              : 'hover:border-brand-secondary/50 hover:bg-brand-card/30'
          )}
        >
          <input
            type="file"
            ref={fileInputRef}
            className="hidden"
            multiple
            accept={INPUT_ACCEPT}
            onChange={e => {
              if (e.target.files) addFiles(e.target.files);
              e.currentTarget.value = '';
            }}
          />

          <div className="relative">
            <motion.div
              animate={isDragging ? { scale: 1.2, rotate: 10 } : { scale: 1, rotate: 0 }}
              className="w-20 h-20 bg-brand-card border border-brand-border rounded-2xl flex items-center justify-center shadow-2xl group-hover:border-brand-accent/50 transition-colors"
            >
              <Upload
                className={cn(
                  'w-8 h-8 transition-colors',
                  isDragging ? 'text-brand-accent' : 'text-brand-secondary group-hover:text-brand-primary'
                )}
              />
            </motion.div>
            <div className="absolute -bottom-2 -right-2 w-8 h-8 bg-brand-accent rounded-full border-4 border-brand-bg flex items-center justify-center">
              <div className="w-1.5 h-1.5 bg-white rounded-full animate-pulse" />
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl font-medium tracking-tight">Arraste suas imagens aqui</h2>
            <p className="text-brand-secondary max-w-xs mx-auto">
              Suporte para PNG, JPG, WEBP, AVIF e HEIC. Ate 20MB por arquivo.
            </p>
          </div>

          <div className="flex gap-2 mt-4 flex-wrap justify-center">
            {SUPPORTED_EXTENSIONS.map(ext => (
              <span
                key={ext}
                className="px-3 py-1 bg-brand-card border border-brand-border rounded-md text-[10px] font-mono text-brand-secondary"
              >
                {ext}
              </span>
            ))}
          </div>

        </motion.div>

        {files.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex justify-between items-center px-2"
          >
            <h3 className="text-sm font-mono text-brand-secondary uppercase tracking-widest">Fila ({files.length})</h3>
            <button
              onClick={clearAll}
              className="text-xs font-mono text-red-400/70 hover:text-red-400 flex items-center gap-2 transition-colors group"
            >
              <X className="w-3 h-3 group-hover:rotate-90 transition-transform" />
              Limpar tudo
            </button>
          </motion.div>
        )}

        <div className="grid grid-cols-1 gap-4">
          <AnimatePresence mode="popLayout">
            {files.map(file => (
              <motion.div
                key={file.id}
                layout
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, x: -20 }}
                className="glass rounded-2xl p-4 md:p-6 flex flex-col md:flex-row items-center gap-6 group"
              >
                <div className="relative w-full md:w-48 aspect-video md:aspect-square rounded-xl overflow-hidden bg-black/20 border border-brand-border shrink-0">
                  <AnimatePresence mode="wait">
                    <motion.img
                      key={file.status === 'completed' ? 'converted' : 'original'}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      src={file.status === 'completed' ? file.convertedUrl : file.preview}
                      alt="preview"
                      className="w-full h-full object-cover"
                    />
                  </AnimatePresence>

                  {file.status === 'completed' && (
                    <div className="absolute top-2 left-2 flex gap-1">
                      <span className="px-2 py-0.5 bg-brand-accent text-[8px] font-bold uppercase rounded-md shadow-lg">
                        Convertido
                      </span>
                    </div>
                  )}

                  {file.status === 'completed' && (
                    <div className="absolute inset-0 bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="flex gap-2">
                        <button
                          onClick={() => window.open(file.convertedUrl)}
                          className="p-2 bg-white/10 hover:bg-white/20 rounded-full backdrop-blur-sm transition-colors"
                          title="Ver tamanho completo"
                        >
                          <Maximize2 className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-4 w-full">
                  <div className="flex justify-between items-start gap-4">
                    <div>
                      <h3 className="font-medium truncate max-w-[200px] md:max-w-md">{file.file.name}</h3>
                      <p className="text-xs text-brand-secondary font-mono mt-1">
                        {formatSize(file.originalSize)}
                        {file.convertedSize && (
                          <span className="text-brand-accent ml-2">
                            {' -> '}
                            {formatSize(file.convertedSize)} ({Math.round((1 - file.convertedSize / file.originalSize) * 100)}%
                            menor)
                          </span>
                        )}
                      </p>
                    </div>
                    <button
                      onClick={() => removeFile(file.id)}
                      className="p-2 hover:bg-white/5 rounded-lg text-brand-secondary hover:text-red-400 transition-colors"
                      title="Remover arquivo"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-2 bg-brand-bg/50 border border-brand-border p-1 rounded-lg">
                      {displayFormats.map(format => {
                        const enabled = isFormatEnabled(format);
                        return (
                          <button
                            key={format}
                            disabled={file.status !== 'idle' || !enabled}
                            onClick={() => updateFileById(file.id, currentFile => ({ ...currentFile, targetFormat: format }))}
                            className={cn(
                              'px-3 py-1 rounded-md text-[11px] font-mono uppercase transition-all',
                              file.targetFormat === format
                                ? 'bg-brand-accent text-white shadow-lg shadow-brand-accent/20'
                                : 'text-brand-secondary hover:text-brand-primary',
                              !enabled && 'opacity-40 cursor-not-allowed hover:text-brand-secondary'
                            )}
                            title={!enabled ? `${format.toUpperCase()} indisponivel no servidor` : undefined}
                          >
                            {format}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex-1" />

                    {file.status === 'idle' && (
                      <button
                        onClick={() => convertImage(file)}
                        className="flex items-center gap-2 bg-brand-primary text-brand-bg px-6 py-2 rounded-xl font-medium hover:bg-brand-secondary transition-all active:scale-95"
                      >
                        Converter <ArrowRight className="w-4 h-4" />
                      </button>
                    )}

                    {file.status === 'processing' && (
                      <div className="flex items-center gap-3 text-brand-accent">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span className="text-sm font-medium">Processando...</span>
                      </div>
                    )}

                    {file.status === 'completed' && (
                      <a
                        href={file.convertedUrl}
                        download={`converted-${file.file.name.split('.')[0]}.${file.targetFormat}`}
                        className="flex items-center gap-2 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-6 py-2 rounded-xl font-medium hover:bg-emerald-500/20 transition-all"
                      >
                        <Download className="w-4 h-4" /> Baixar
                      </a>
                    )}
                  </div>

                  {(file.status === 'processing' || file.status === 'completed') && (
                    <div className="space-y-2">
                      <div className="flex justify-between text-[10px] font-mono text-brand-secondary uppercase tracking-wider">
                        <span>Progresso da conversão</span>
                        <span>{file.progress}%</span>
                      </div>
                      <div className="h-1.5 w-full bg-brand-border rounded-full overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${file.progress}%` }}
                          className={cn(
                            'h-full transition-all duration-300',
                            file.status === 'completed' ? 'bg-emerald-500' : 'bg-brand-accent'
                          )}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {files.length === 0 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-20 space-y-4">
            <p className="text-brand-secondary/40 text-sm">Nenhum arquivo na fila para processar</p>
          </motion.div>
        )}
      </main>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50"
          >
            <div
              className={cn(
                'flex items-center gap-3 px-6 py-3 rounded-2xl shadow-2xl border backdrop-blur-xl',
                toast.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                  : 'bg-red-500/10 border-red-500/20 text-red-400'
              )}
            >
              {toast.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <X className="w-5 h-5" />}
              <span className="text-sm font-medium">{toast.message}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <footer className="max-w-5xl mx-auto mt-20 pt-8 border-t border-brand-border flex justify-center items-center text-brand-secondary text-xs font-mono uppercase tracking-widest">
        <div className="flex items-center justify-center gap-4 text-center">
          <span> 2026 PixelShift Labs</span>
          <div className="w-1 h-1 bg-brand-border rounded-full" />
          <span>Processamento de imagens </span>
        </div>
      </footer>
    </div>
  );
}
