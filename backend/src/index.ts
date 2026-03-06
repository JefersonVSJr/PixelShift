import cors from 'cors';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import sharp from 'sharp';

type OutputFormat = 'jpeg' | 'png' | 'webp' | 'heic' | 'avif';

type ConversionCapabilities = {
  formats: Record<OutputFormat, boolean>;
};

const app = express();
const port = Number(process.env.PORT ?? 8787);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024,
  },
});

const OUTPUT_MIME: Record<OutputFormat, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  avif: 'image/avif',
};

const OUTPUT_EXT: Record<OutputFormat, string> = {
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
  heic: 'heic',
  avif: 'avif',
};

const capabilities: ConversionCapabilities = {
  formats: {
    jpeg: true,
    png: true,
    webp: true,
    heic: false,
    avif: false,
  },
};

function normalizeOutputFormat(value: unknown): OutputFormat | null {
  if (typeof value !== 'string') return null;
  const format = value.toLowerCase();
  if (format === 'jpg' || format === 'jpeg') return 'jpeg';
  if (format === 'png') return 'png';
  if (format === 'webp') return 'webp';
  if (format === 'heic' || format === 'heif') return 'heic';
  if (format === 'avif') return 'avif';
  return null;
}

function parseQuality(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 82;
  return Math.min(100, Math.max(1, Math.round(parsed)));
}

function stripExtension(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '');
}

async function detectEncodeSupport(format: 'heic' | 'avif'): Promise<boolean> {
  try {
    const input = await sharp({
      create: {
        width: 2,
        height: 2,
        channels: 3,
        background: { r: 64, g: 128, b: 255 },
      },
    })
      .png()
      .toBuffer();

    if (format === 'heic') {
      await sharp(input).heif({ compression: 'hevc', quality: 70 }).toBuffer();
    } else {
      await sharp(input).heif({ compression: 'av1', quality: 50 }).toBuffer();
    }

    return true;
  } catch {
    return false;
  }
}

function applyOutputFormat(
  pipeline: sharp.Sharp,
  targetFormat: OutputFormat,
  quality: number
): sharp.Sharp {
  if (targetFormat === 'jpeg') return pipeline.jpeg({ quality, mozjpeg: true });
  if (targetFormat === 'png') return pipeline.png({ compressionLevel: 9, quality });
  if (targetFormat === 'webp') return pipeline.webp({ quality });
  if (targetFormat === 'avif') return pipeline.heif({ compression: 'av1', quality });
  return pipeline.heif({ compression: 'hevc', quality });
}

app.use(cors());

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'pixelshift-converter', capabilities });
});

app.get('/api/capabilities', (_req: Request, res: Response) => {
  res.json(capabilities);
});

app.post('/api/convert', upload.single('file'), async (req: Request, res: Response) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'Arquivo nao enviado.' });
    return;
  }

  const targetFormat = normalizeOutputFormat(req.body.targetFormat);
  if (!targetFormat) {
    res.status(400).json({ error: 'Formato de destino invalido.' });
    return;
  }

  if (!capabilities.formats[targetFormat]) {
    const fallbackFormat = targetFormat === 'heic' && capabilities.formats.avif ? 'avif' : null;
    res.status(400).json({
      error: `Formato ${targetFormat.toUpperCase()} indisponivel no servidor atual.`,
      fallbackFormat,
    });
    return;
  }

  const quality = parseQuality(req.body.quality);

  try {
    const pipeline = sharp(file.buffer, { failOn: 'none' }).rotate();
    const outputBuffer = await applyOutputFormat(pipeline, targetFormat, quality).toBuffer();
    const outputName = `${stripExtension(file.originalname) || 'converted'}.${OUTPUT_EXT[targetFormat]}`;

    res.setHeader('Content-Type', OUTPUT_MIME[targetFormat]);
    res.setHeader('Content-Disposition', `attachment; filename="${outputName}"`);
    res.status(200).send(outputBuffer);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro desconhecido';
    res.status(500).json({ error: `Falha ao converter imagem: ${message}` });
  }
});

async function startServer() {
  capabilities.formats.heic = await detectEncodeSupport('heic');
  capabilities.formats.avif = await detectEncodeSupport('avif');

  app.listen(port, () => {
    console.log(`PixelShift backend ativo em http://localhost:${port}`);
    console.log(
      `Saidas disponiveis: jpeg=${capabilities.formats.jpeg}, png=${capabilities.formats.png}, webp=${capabilities.formats.webp}, heic=${capabilities.formats.heic}, avif=${capabilities.formats.avif}`
    );
  });
}

void startServer();
