/**
 * Експорт звіту ЛР3: Word (docx) і Excel (exceljs).
 * Зображення графіків рендерить клієнт (ECharts getDataURL, ширина 1200 px, pixelRatio 2) і надсилає разом з таблицями.
 */
import { AlignmentType, Document, ImageRun, Packer, Paragraph, TextRun, convertMillimetersToTwip } from 'docx';
import ExcelJS from 'exceljs';

export interface ExportCell {
  value: number | null;
  changed?: boolean;
  original?: number | null;
}

export interface ExportFigure {
  number: number;
  title: string;
  comment: string | null;
  /** «Значення змінено в режимі експерта: ...» або null */
  note: string | null;
  image: Buffer;
  width: number;
  height: number;
  table: {
    head: string;
    columns: string[];
    extraLabel?: string;
    unit: string;
    digits: number;
    rows: { label: string; cells: ExportCell[]; extra?: number | null }[];
  };
}

const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ukDate = (d: Date) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;

export const exportFileName = (d: Date, format: 'docx' | 'xlsx') => `Zvit-${isoDate(d)}.${format}`;

/** Лише короткі тире: довге і середнє тире замінюються дефісом. */
export const shortDashes = (s: string) => s.replace(/[–—]/g, '-');

export const figureCaption = (n: number, title: string) => shortDashes(`Рисунок ${n} - ${title}`);

const fmt = (v: number | null | undefined, digits: number) =>
  v == null ? '' : v.toLocaleString('uk-UA', { minimumFractionDigits: 0, maximumFractionDigits: digits });

/* ---------------- Word ---------------- */

/** Поля 2/1/2/2 см: верхнє, праве, нижнє, ліве. Ширина тексту: 210 - 10 - 20 = 180 мм. */
const MARGIN = { top: 20, right: 10, bottom: 20, left: 20 };
const TEXT_WIDTH_PX = Math.round(((210 - MARGIN.left - MARGIN.right) / 25.4) * 96);

export async function buildDocx(title: string, date: Date, figures: ExportFigure[]): Promise<Buffer> {
  const children: Paragraph[] = [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [new TextRun({ text: shortDashes(title), bold: true })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: [new TextRun(`Дата формування: ${ukDate(date)}`)] }),
  ];
  for (const f of figures) {
    const height = Math.round((TEXT_WIDTH_PX * f.height) / f.width);
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        keepNext: true,
        spacing: { before: 240, line: 240 },
        children: [new ImageRun({ type: 'png', data: f.image, transformation: { width: TEXT_WIDTH_PX, height } })],
      }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [new TextRun(figureCaption(f.number, f.title))] }),
    );
    if (f.comment) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          indent: { firstLine: convertMillimetersToTwip(12.5) },
          children: [new TextRun({ text: 'Експертна оцінка: ', bold: true }), new TextRun(shortDashes(f.comment))],
        }),
      );
    }
    if (f.note) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          indent: { firstLine: convertMillimetersToTwip(12.5) },
          children: [new TextRun({ text: shortDashes(f.note), italics: true })],
        }),
      );
    }
  }
  const doc = new Document({
    creator: 'Енергомоніторинг',
    title: shortDashes(title),
    styles: {
      default: {
        document: {
          run: { font: 'Times New Roman', size: 28 },
          paragraph: { spacing: { line: 360 } },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: convertMillimetersToTwip(210), height: convertMillimetersToTwip(297) },
            margin: {
              top: convertMillimetersToTwip(MARGIN.top),
              right: convertMillimetersToTwip(MARGIN.right),
              bottom: convertMillimetersToTwip(MARGIN.bottom),
              left: convertMillimetersToTwip(MARGIN.left),
            },
          },
        },
        children,
      },
    ],
  });
  return Packer.toBuffer(doc);
}

/* ---------------- Excel ---------------- */

const CHANGED_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFBF1E4' } };
const HEAD_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2EE' } };
const numFmt = (digits: number) => (digits > 0 ? `# ##0.${'0'.repeat(digits)}` : '# ##0');
/** Ширина зображення на аркуші, пікселі; висота рядка Excel за замовчуванням - 20 пікселів. */
const SHEET_IMAGE_WIDTH = 900;
const ROW_PX = 20;

export async function buildXlsx(title: string, date: Date, figures: ExportFigure[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Енергомоніторинг';
  wb.created = date;

  const toc = wb.addWorksheet('Зміст');
  toc.addRow([shortDashes(title)]).font = { bold: true, size: 13 };
  toc.addRow([`Дата формування: ${ukDate(date)}`]);
  toc.addRow([]);
  const head = toc.addRow(['№', 'Назва рисунка', 'Аркуш', 'Експертна оцінка']);
  head.font = { bold: true };
  head.eachCell((c) => (c.fill = HEAD_FILL));
  toc.columns = [{ width: 6 }, { width: 70 }, { width: 14 }, { width: 90 }];

  for (const f of figures) {
    const name = `Рисунок ${f.number}`;
    const row = toc.addRow([f.number, shortDashes(f.title), name, f.comment ? shortDashes(f.comment) : '']);
    row.getCell(3).value = { text: name, hyperlink: `#'${name}'!A1` };
    row.getCell(3).font = { color: { argb: 'FF2F6B4F' }, underline: true };
    row.alignment = { vertical: 'top', wrapText: true };

    const ws = wb.addWorksheet(name);
    ws.addRow([figureCaption(f.number, f.title)]).font = { bold: true, size: 12 };
    ws.addRow([f.table.unit ? `Одиниці: ${f.table.unit}` : '']).font = { italic: true, color: { argb: 'FF666666' } };
    const t = f.table;
    const header = ws.addRow([t.head, ...t.columns, ...(t.extraLabel ? [t.extraLabel] : [])]);
    header.font = { bold: true };
    header.eachCell((c) => (c.fill = HEAD_FILL));
    for (const r of t.rows) {
      const line = ws.addRow([r.label, ...r.cells.map((c) => c.value), ...(t.extraLabel ? [r.extra ?? null] : [])]);
      r.cells.forEach((c, i) => {
        const cell = line.getCell(i + 2);
        cell.numFmt = numFmt(t.digits);
        if (c.changed) {
          cell.fill = CHANGED_FILL;
          cell.note = c.value == null ? `видалено, було: ${fmt(c.original ?? null, t.digits)}` : `було: ${fmt(c.original ?? null, t.digits)}`;
        }
      });
      if (t.extraLabel) line.getCell(r.cells.length + 2).numFmt = numFmt(Math.max(t.digits, 1));
    }
    ws.getColumn(1).width = 34;
    for (let i = 2; i <= t.columns.length + 2; i++) ws.getColumn(i).width = 12;

    const top = ws.rowCount + 1;
    const height = Math.round((SHEET_IMAGE_WIDTH * f.height) / f.width);
    const imageId = wb.addImage({ base64: f.image.toString('base64'), extension: 'png' });
    ws.addImage(imageId, { tl: { col: 0, row: top }, ext: { width: SHEET_IMAGE_WIDTH, height } });
    let next = top + Math.ceil(height / ROW_PX) + 2;
    if (f.note) {
      ws.getCell(`A${next}`).value = shortDashes(f.note);
      ws.getCell(`A${next}`).font = { italic: true };
      next++;
    }
    if (f.comment) {
      ws.getCell(`A${next}`).value = 'Експертна оцінка:';
      ws.getCell(`A${next}`).font = { bold: true };
      ws.getCell(`A${next + 1}`).value = shortDashes(f.comment);
      ws.mergeCells(next + 1, 1, next + 1, Math.max(8, t.columns.length + 2));
      ws.getCell(`A${next + 1}`).alignment = { wrapText: true, vertical: 'top' };
      ws.getRow(next + 1).height = Math.max(30, Math.ceil(f.comment.length / 140) * 16);
    }
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
