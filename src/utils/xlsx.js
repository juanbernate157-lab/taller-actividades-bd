// Generador de informes .xlsx sin dependencias externas (OOXML + ZIP sin compresión).

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name);
    const data = Buffer.from(content, 'utf8');
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0); // versión
    common.writeUInt16LE(0x0800, 2); // nombres UTF-8
    common.writeUInt16LE(0x21, 8); // fecha DOS válida (1980-01-01)
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(nameBuf.length, 22);

    const local = Buffer.concat([Buffer.from('PK\x03\x04'), common, nameBuf, data]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00'), common, tail, nameBuf]));
    parts.push(local);
    offset += local.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 0);
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, end]);
}

function esc(value) {
  return String(value ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---------- Estilos ----------
const FONTS = [
  [11, '131A2E'], [18, 'FFFFFF', true], [10, 'C5CCE6'], [9, '667089', true], [18, '111833', true],
  [11, 'FFFFFF', true], [11, 'B42323', true], [11, '99600A', true], [11, '566078', true],
  [11, '0F7A4A', true], [11, '2456C9', true], [11, '131A2E', true],
];
const FILLS = ['111833', 'F1F3FA', '4F46E5', 'F8F9FC', 'FDEAEA', 'FFF3DC', 'EEF0F4', 'E3F6EC', 'E7EFFF'];

const styles = [];
const styleIds = {};
// fill: índice en FILLS + 2 (0 y 1 están reservados por Excel)
function style(name, font, fill = 0, { h = 'center', wrap = false, border = 0, numFmt = 0 } = {}) {
  styleIds[name] = styles.length;
  styles.push(
    `<xf numFmtId="${numFmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${h}" vertical="center"${wrap ? ' wrapText="1"' : ''}/></xf>`
  );
}

style('default', 0, 0, { h: 'general' });
style('title', 1, 2, { h: 'left' });
style('subtitle', 2, 2, { h: 'left' });
style('kpiLabel', 3, 3);
style('kpiValue', 4, 3);
style('kpiHours', 4, 3, { numFmt: 164 });
style('kpiPct', 4, 3, { numFmt: 9 });
style('head', 5, 4);
style('headLeft', 5, 4, { h: 'left' });
for (const [suffix, fill] of [['', 0], ['Alt', 5]]) {
  style(`center${suffix}`, 0, fill, { border: 1 });
  style(`text${suffix}`, 0, fill, { h: 'left', wrap: true, border: 1 });
  style(`date${suffix}`, 0, fill, { border: 1, numFmt: 165 });
  style(`time${suffix}`, 0, fill, { border: 1, numFmt: 166 });
  style(`hours${suffix}`, 0, fill, { border: 1, numFmt: 167 });
}
style('alta', 6, 6, { border: 1 });
style('media', 7, 7, { border: 1 });
style('baja', 8, 8, { border: 1 });
style('completada', 9, 9, { border: 1 });
style('en_progreso', 10, 10, { border: 1 });
style('pendiente', 7, 7, { border: 1 });
style('cancelada', 8, 8, { border: 1 });
style('total', 11, 3);
style('totalHours', 11, 3, { numFmt: 167 });

const solid = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/></patternFill></fill>`;
const stylesXml = () => `<?xml version="1.0" encoding="UTF-8"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4"><numFmt numFmtId="164" formatCode="0.0"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/><numFmt numFmtId="166" formatCode="hh:mm"/><numFmt numFmtId="167" formatCode="0.00"/></numFmts>
<fonts count="${FONTS.length}">${FONTS.map(([sz, rgb, bold]) => `<font>${bold ? '<b/>' : ''}<sz val="${sz}"/><color rgb="FF${rgb}"/><name val="Calibri"/></font>`).join('')}</fonts>
<fills count="${FILLS.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${FILLS.map(solid).join('')}</fills>
<borders count="2"><border/><border><left/><right/><top/><bottom style="thin"><color rgb="FFDDE1EC"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="${styles.length}">${styles.join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

// ---------- Celdas y hojas ----------
const str = (ref, value, s) => `<c r="${ref}" s="${styleIds[s]}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
const num = (ref, value, s) => `<c r="${ref}" s="${styleIds[s]}">${value === null ? '' : `<v>${value}</v>`}</c>`;
const formula = (ref, f, cached, s) => `<c r="${ref}" s="${styleIds[s]}"><f>${esc(f)}</f><v>${cached}</v></c>`;
const row = (r, cells, height) => `<row r="${r}"${height ? ` ht="${height}" customHeight="1"` : ''}>${cells.join('')}</row>`;

function sheet({ widths, rows, merges, freezeRow, filter }) {
  const pane = freezeRow
    ? `<pane ySplit="${freezeRow}" topLeftCell="A${freezeRow + 1}" activePane="bottomLeft" state="frozen"/>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0" showGridLines="0">${pane}</sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="18"/>
<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rows.join('')}</sheetData>
${filter ? `<autoFilter ref="${filter}"/>` : ''}
<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

const COLS = 'ABCDEFGHIJ'.split('');

function banner(cols, title, subtitle) {
  const last = cols[cols.length - 1];
  return {
    rows: [
      row(1, cols.map((c, i) => str(`${c}1`, i ? '' : title, 'title')), 34),
      row(2, cols.map((c, i) => str(`${c}2`, i ? '' : subtitle, 'subtitle')), 20),
    ],
    merges: [`A1:${last}1`, `A2:${last}2`],
  };
}

const ESTADOS = { pendiente: 'Pendiente', en_progreso: 'En progreso', completada: 'Completada', cancelada: 'Cancelada' };
const PRIORIDADES = { baja: 'Baja', media: 'Media', alta: 'Alta' };

// Número de serie de Excel para una fecha 'YYYY-MM-DD'.
const excelDate = (iso) => (Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86400000;
const excelTime = (hhmm) => {
  if (!hhmm) return null;
  const [h, m] = String(hhmm).split(':').map(Number);
  return (h * 60 + m) / 1440;
};

function activitiesSheet(actividades, subtitle) {
  const head = banner(COLS, 'Informe de Actividades Diarias', subtitle);
  const first = 7;
  const last = first + Math.max(actividades.length, 1) - 1;
  const total = actividades.length;
  const done = actividades.filter((a) => a.estado === 'completada').length;
  const minutes = actividades
    .filter((a) => a.estado !== 'cancelada')
    .reduce((acc, a) => acc + Number(a.duracion_minutos || 0), 0);

  const range = (c) => `${c}${first}:${c}${last}`;
  const kpis = [
    ['A', 'C', 'Actividades', `SUBTOTAL(103,${range('D')})`, total, 'kpiValue'],
    ['D', 'D', 'Completadas', `COUNTIF(${range('G')},"Completada")`, done, 'kpiValue'],
    ['E', 'G', 'Tiempo total (horas)', `(SUM(${range('H')})-SUMIF(${range('G')},"Cancelada",${range('H')}))/60`, minutes / 60, 'kpiHours'],
    ['H', 'J', 'Cumplimiento', `IFERROR(COUNTIF(${range('G')},"Completada")/COUNTA(${range('D')}),0)`, total ? done / total : 0, 'kpiPct'],
  ];
  const labelCells = [];
  const valueCells = [];
  const merges = [...head.merges];
  for (const [from, to, label, f, cached, s] of kpis) {
    for (let i = COLS.indexOf(from); i <= COLS.indexOf(to); i += 1) {
      const c = COLS[i];
      labelCells.push(str(`${c}4`, c === from ? label : '', 'kpiLabel'));
      valueCells.push(c === from ? formula(`${c}5`, f, cached, s) : str(`${c}5`, '', 'kpiValue'));
    }
    if (from !== to) merges.push(`${from}4:${to}4`, `${from}5:${to}5`);
  }

  const titles = ['ID', 'Fecha', 'Hora', 'Título', 'Categoría', 'Prioridad', 'Estado', 'Duración (min)', 'Calificación', 'Descripción'];
  const rows = [
    ...head.rows,
    row(4, labelCells),
    row(5, valueCells, 30),
    row(6, titles.map((t, i) => str(`${COLS[i]}6`, t, i === 3 || i === 9 ? 'headLeft' : 'head')), 24),
  ];

  actividades.forEach((a, idx) => {
    const r = first + idx;
    const alt = idx % 2 ? 'Alt' : '';
    const stars = a.calificacion ? '★'.repeat(a.calificacion) + '☆'.repeat(5 - a.calificacion) : '';
    const longest = Math.max(String(a.titulo || '').length / 40, String(a.descripcion || '').length / 58);
    rows.push(
      row(
        r,
        [
          num(`A${r}`, Number(a.id), `center${alt}`),
          num(`B${r}`, excelDate(a.fecha), `date${alt}`),
          num(`C${r}`, excelTime(a.hora_inicio), `time${alt}`),
          str(`D${r}`, a.titulo, `text${alt}`),
          str(`E${r}`, a.categoria_nombre || 'Sin categoría', `center${alt}`),
          str(`F${r}`, PRIORIDADES[a.prioridad] || a.prioridad, PRIORIDADES[a.prioridad] ? a.prioridad : `center${alt}`),
          str(`G${r}`, ESTADOS[a.estado] || a.estado, ESTADOS[a.estado] ? a.estado : `center${alt}`),
          num(`H${r}`, Number(a.duracion_minutos || 0), `center${alt}`),
          str(`I${r}`, stars, `center${alt}`),
          str(`J${r}`, a.descripcion || '', `text${alt}`),
        ],
        Math.min(Math.max(Math.ceil(longest), 2), 8) * 16
      )
    );
  });

  return sheet({
    widths: [7, 13, 9, 44, 15, 12, 14, 16, 14, 60],
    rows,
    merges,
    freezeRow: 6,
    filter: `A6:J${last}`,
  });
}

function summarySheet(actividades) {
  const cols = ['A', 'B', 'C', 'D'];
  const head = banner(cols, 'Resumen por categoría', 'No incluye actividades canceladas');
  const groups = new Map();
  for (const a of actividades) {
    if (a.estado === 'cancelada') continue;
    const key = a.categoria_nombre || 'Sin categoría';
    const g = groups.get(key) || { count: 0, minutes: 0 };
    g.count += 1;
    g.minutes += Number(a.duracion_minutos || 0);
    groups.set(key, g);
  }
  const sorted = [...groups].sort((x, y) => y[1].minutes - x[1].minutes);
  const rows = [...head.rows, row(4, ['Categoría', 'Actividades', 'Minutos', 'Horas'].map((t, i) => str(`${cols[i]}4`, t, 'head')), 24)];
  let r = 5;
  for (const [name, g] of sorted) {
    rows.push(row(r, [str(`A${r}`, name, 'center'), num(`B${r}`, g.count, 'center'), num(`C${r}`, g.minutes, 'center'), formula(`D${r}`, `C${r}/60`, g.minutes / 60, 'hours')]));
    r += 1;
  }
  if (sorted.length) {
    const sum = (k) => sorted.reduce((acc, [, g]) => acc + g[k], 0);
    rows.push(
      row(r, [
        str(`A${r}`, 'Total', 'total'),
        formula(`B${r}`, `SUM(B5:B${r - 1})`, sum('count'), 'total'),
        formula(`C${r}`, `SUM(C5:C${r - 1})`, sum('minutes'), 'total'),
        formula(`D${r}`, `SUM(D5:D${r - 1})`, sum('minutes') / 60, 'totalHours'),
      ])
    );
  }
  return sheet({ widths: [24, 16, 16, 14], rows, merges: head.merges });
}

function buildActivitiesWorkbook(actividades, { subtitle = '' } = {}) {
  const ns = 'http://schemas.openxmlformats.org';
  const ct = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const rel = `${ns}/officeDocument/2006/relationships`;
  return zip({
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${ct}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${ct}.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${ct}.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="${ct}.worksheet+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets><sheet name="Actividades" sheetId="1" r:id="rId1"/><sheet name="Resumen" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">Actividades!$6:$6</definedName></definedNames></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': stylesXml(),
    'xl/worksheets/sheet1.xml': activitiesSheet(actividades, subtitle),
    'xl/worksheets/sheet2.xml': summarySheet(actividades),
  });
}

module.exports = { buildActivitiesWorkbook };
