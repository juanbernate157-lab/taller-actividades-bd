const express = require('express');
const PDFDocument = require('pdfkit');
const { requireAuth } = require('../middleware/auth');
const { handleSqlError } = require('../utils/sqlError');
const { listFilteredActivities, getUserSummary } = require('../utils/activityQueries');
const { buildActivitiesWorkbook } = require('../utils/xlsx');

const router = express.Router();
router.use(requireAuth);

function escapeCsvCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatEstado(estado) {
  const map = {
    pendiente: 'Pendiente',
    en_progreso: 'En progreso',
    completada: 'Completada',
    cancelada: 'Cancelada',
  };
  return map[estado] || estado;
}

function formatPrioridad(prioridad) {
  const map = {
    baja: 'Baja',
    media: 'Media',
    alta: 'Alta',
  };
  return map[prioridad] || prioridad;
}

router.get('/csv', async (req, res) => {
  try {
    const actividades = await listFilteredActivities(req.user.id, req.query || {});

    const headers = [
      'ID',
      'Fecha',
      'Hora inicio',
      'Título',
      'Categoría',
      'Prioridad',
      'Estado',
      'Duración (min)',
      'Calificación',
      'Descripción',
    ];

    const lines = [headers.map(escapeCsvCell).join(',')];
    for (const act of actividades) {
      lines.push(
        [
          act.id,
          act.fecha,
          act.hora_inicio || '',
          act.titulo,
          act.categoria_nombre,
          formatPrioridad(act.prioridad),
          formatEstado(act.estado),
          act.duracion_minutos,
          act.calificacion || '',
          act.descripcion || '',
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }

    const csvContent = `\uFEFF${lines.join('\r\n')}`;
    const fechaArchivo = new Date().toISOString().slice(0, 10);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="informe-actividades-${fechaArchivo}.csv"`);
    return res.send(csvContent);
  } catch (err) {
    return handleSqlError(err, res);
  }
});

router.get('/xlsx', async (req, res) => {
  try {
    const actividades = await listFilteredActivities(req.user.id, req.query || {});
    const generado = new Date().toLocaleDateString('es-CO', { timeZone: 'America/Bogota' });
    const buffer = buildActivitiesWorkbook(actividades, {
      subtitle: `Bitácora Diaria Pro  •  ${req.user.nombre_completo}  •  Generado el ${generado}`,
    });
    const fechaArchivo = new Date().toISOString().slice(0, 10);

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="informe-actividades-${fechaArchivo}.xlsx"`);
    return res.send(buffer);
  } catch (err) {
    return handleSqlError(err, res);
  }
});

router.get('/pdf', async (req, res) => {
  try {
    const filters = req.query || {};
    const actividades = await listFilteredActivities(req.user.id, filters);
    const resumen = await getUserSummary(req.user.id, filters.fecha_inicio, filters.fecha_fin);

    const fechaArchivo = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="informe-actividades-${fechaArchivo}.pdf"`);

    const doc = new PDFDocument({ size: 'A4', margin: 42, bufferPages: true });
    doc.pipe(res);

    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const left = doc.page.margins.left;

    // Header Banner
    doc.rect(left, 36, pageWidth, 64).fill('#0F172A');
    doc.fillColor('#FFFFFF').fontSize(18).font('Helvetica-Bold').text('Informe de Actividades Diarias', left + 16, 48);
    doc.fillColor('#94A3B8').fontSize(9.5).font('Helvetica').text(
      `Usuario: ${req.user.nombre_completo} (${req.user.correo})  |  Generado: ${new Date().toLocaleString('es-CO')}`,
      left + 16,
      74
    );

    let y = 116;

    // Filter summary line
    const rangoTxt =
      filters.fecha_inicio || filters.fecha_fin
        ? `Rango: ${filters.fecha_inicio || 'Inicio'} a ${filters.fecha_fin || 'Hoy'}`
        : 'Rango: Todas las fechas registradas';
    const estadoTxt = filters.estado && filters.estado !== 'todos' ? ` | Estado: ${formatEstado(filters.estado)}` : '';
    doc.fillColor('#475569').fontSize(9).font('Helvetica').text(`${rangoTxt}${estadoTxt}`, left, y);
    y += 18;

    // KPI Cards
    const totalHoras = (Number(resumen.total_minutos || 0) / 60).toFixed(1);
    const kpis = [
      { label: 'Total actividades', value: String(resumen.total_actividades || 0) },
      { label: 'Completadas', value: String(resumen.completadas || 0) },
      { label: 'Tiempo invertido', value: `${totalHoras} h` },
      { label: 'Cumplimiento', value: `${resumen.tasa_cumplimiento || 0}%` },
    ];
    const cardGap = 10;
    const cardWidth = (pageWidth - cardGap * 3) / 4;

    kpis.forEach((kpi, idx) => {
      const x = left + idx * (cardWidth + cardGap);
      doc.roundedRect(x, y, cardWidth, 48, 6).fillAndStroke('#F8FAFC', '#CBD5E1');
      doc.fillColor('#64748B').fontSize(8).font('Helvetica').text(kpi.label, x + 10, y + 8, { width: cardWidth - 20 });
      doc.fillColor('#0F172A').fontSize(15).font('Helvetica-Bold').text(kpi.value, x + 10, y + 22, { width: cardWidth - 20 });
    });

    y += 66;

    // Table Header
    const colWidths = [64, 42, 165, 76, 56, 66, 42];
    const colTitles = ['Fecha', 'Hora', 'Actividad', 'Categoría', 'Prioridad', 'Estado', 'Min'];

    function drawTableHeader(posY) {
      doc.rect(left, posY, pageWidth, 22).fill('#1E293B');
      let cx = left + 6;
      doc.fillColor('#FFFFFF').fontSize(8.5).font('Helvetica-Bold');
      colTitles.forEach((title, i) => {
        doc.text(title, cx, posY + 6, { width: colWidths[i] - 6, ellipsis: true });
        cx += colWidths[i];
      });
      return posY + 24;
    }

    y = drawTableHeader(y);

    if (actividades.length === 0) {
      doc.fillColor('#64748B').fontSize(10).font('Helvetica').text(
        'No se encontraron actividades registradas con los filtros seleccionados.',
        left,
        y + 14
      );
    } else {
      actividades.forEach((act, idx) => {
        const descLine = act.descripcion ? `\n${act.descripcion}` : '';
        const textBlock = `${act.titulo}${descLine}`;
        doc.fontSize(8.5).font('Helvetica');
        const textHeight = doc.heightOfString(textBlock, { width: colWidths[2] - 8 });
        const rowHeight = Math.max(22, Math.min(textHeight + 10, 68));

        if (y + rowHeight > doc.page.height - 54) {
          doc.addPage();
          y = drawTableHeader(42);
        }

        if (idx % 2 === 0) {
          doc.rect(left, y, pageWidth, rowHeight).fill('#F8FAFC');
        }

        let cx = left + 6;
        doc.fillColor('#0F172A').fontSize(8.5).font('Helvetica');
        const cells = [
          act.fecha || '',
          act.hora_inicio || '--:--',
          textBlock,
          act.categoria_nombre || 'Sin cat.',
          formatPrioridad(act.prioridad),
          formatEstado(act.estado),
          String(act.duracion_minutos || 0),
        ];

        cells.forEach((val, i) => {
          doc.text(val, cx, y + 6, {
            width: colWidths[i] - 6,
            height: rowHeight - 8,
            ellipsis: true,
          });
          cx += colWidths[i];
        });

        doc.moveTo(left, y + rowHeight).lineTo(left + pageWidth, y + rowHeight).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
        y += rowHeight;
      });
    }

    // Footer with page numbers
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      doc.fillColor('#94A3B8').fontSize(8).font('Helvetica').text(
        `Bitácora Diaria Pro  •  Página ${i + 1} de ${range.count}`,
        left,
        doc.page.height - 30,
        { width: pageWidth, align: 'center' }
      );
    }

    doc.end();
  } catch (err) {
    return handleSqlError(err, res);
  }
});

module.exports = router;
