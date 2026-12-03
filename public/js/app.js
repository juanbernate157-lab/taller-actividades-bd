const state = {
  user: null,
  categorias: [],
  actividades: [],
  currentView: 'bandeja',
  activeChip: 'todas',
  charts: { categorias: null, dias: null },
};

const VIEW_META = {
  bandeja: { title: 'Bandeja de actividades', subtitle: 'Consulta, filtra y gestiona tu jornada diaria' },
  dashboard: { title: 'Dashboard analítico', subtitle: 'Resumen estadístico calculado por PostgreSQL' },
  auditoria: { title: 'Triggers y Procedimientos SQL', subtitle: 'Bitácora automática en auditoria_actividades' },
  informes: { title: 'Centro de informes', subtitle: 'Descarga reportes en PDF y Excel listos para entregar' },
};

const ESTADO_LABELS = {
  pendiente: 'Pendiente',
  en_progreso: 'En progreso',
  completada: 'Completada',
  cancelada: 'Cancelada',
};

const PRIO_LABELS = {
  alta: 'Alta',
  media: 'Media',
  baja: 'Baja',
};

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function icon(name) {
  return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg, isError = false) {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${isError ? 'error' : ''}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Error al comunicarse con el servidor.');
  }
  return data;
}

function applySavedTheme() {
  const saved = localStorage.getItem('bitacora_theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('bitacora_theme', next);
  if (state.currentView === 'dashboard') {
    loadDashboard();
  }
}

function showAuthScreen() {
  document.getElementById('auth-view').classList.remove('hidden');
  document.getElementById('app-shell').classList.add('hidden');
}

function showAppShell() {
  document.getElementById('auth-view').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');

  const u = state.user;
  document.getElementById('user-name').textContent = u.nombre_completo;
  document.getElementById('user-email').textContent = u.correo;
  document.getElementById('user-avatar').textContent = (u.nombre_completo || 'U')[0].toUpperCase();
}

function switchAuthTab(tab) {
  const isLogin = tab === 'login';
  document.getElementById('tab-login').classList.toggle('active', isLogin);
  document.getElementById('tab-register').classList.toggle('active', !isLogin);
  document.getElementById('login-form').classList.toggle('hidden', !isLogin);
  document.getElementById('register-form').classList.toggle('hidden', isLogin);
  document.getElementById('auth-error').classList.add('hidden');
}

async function loginWith(correo, password) {
  const errBox = document.getElementById('auth-error');
  errBox.classList.add('hidden');
  try {
    const { user } = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ correo, password }),
    });
    state.user = user;
    await bootAuthenticatedApp();
    showToast(`¡Bienvenido, ${user.nombre_completo}!`);
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('hidden');
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const errBox = document.getElementById('auth-error');
  errBox.classList.add('hidden');
  try {
    const nombre_completo = document.getElementById('reg-nombre').value;
    const correo = document.getElementById('reg-correo').value;
    const password = document.getElementById('reg-password').value;

    const { user } = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ nombre_completo, correo, password }),
    });
    state.user = user;
    await bootAuthenticatedApp();
    showToast('Cuenta creada. Trigger SQL generó tus categorías base.');
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('hidden');
  }
}

async function handleLogout() {
  await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
  state.user = null;
  showAuthScreen();
}

async function bootAuthenticatedApp() {
  showAppShell();
  await loadCategorias();
  switchView('bandeja');
}

async function loadCategorias() {
  const { categorias } = await api('/api/categorias');
  state.categorias = categorias;

  const filterSelect = document.getElementById('filter-categoria');
  const modalSelect = document.getElementById('act-categoria');

  filterSelect.innerHTML = '<option value="todas">Todas las categorías</option>';
  modalSelect.innerHTML = '<option value="">Sin categoría</option>';

  categorias.forEach((c) => {
    filterSelect.innerHTML += `<option value="${c.id}">${escapeHtml(c.nombre)}</option>`;
    modalSelect.innerHTML += `<option value="${c.id}">${escapeHtml(c.nombre)}</option>`;
  });
}

function getCurrentFilters() {
  const params = new URLSearchParams();
  const q = document.getElementById('filter-q').value.trim();
  const categoria_id = document.getElementById('filter-categoria').value;
  const prioridad = document.getElementById('filter-prioridad').value;
  let fecha_inicio = document.getElementById('filter-desde').value;
  let fecha_fin = document.getElementById('filter-hasta').value;
  let estado = 'todos';

  if (state.activeChip === 'hoy') {
    fecha_inicio = todayIso();
    fecha_fin = todayIso();
  } else if (['pendiente', 'en_progreso', 'completada'].includes(state.activeChip)) {
    estado = state.activeChip;
  }

  if (q) params.set('q', q);
  if (categoria_id && categoria_id !== 'todas') params.set('categoria_id', categoria_id);
  if (prioridad && prioridad !== 'todas') params.set('prioridad', prioridad);
  if (estado !== 'todos') params.set('estado', estado);
  if (fecha_inicio) params.set('fecha_inicio', fecha_inicio);
  if (fecha_fin) params.set('fecha_fin', fecha_fin);

  return params;
}

async function loadActividades() {
  const params = getCurrentFilters();
  const { actividades } = await api(`/api/actividades?${params.toString()}`);
  state.actividades = actividades;
  renderActividades();
}

function renderActividades() {
  const list = document.getElementById('activities-list');
  const statsBar = document.getElementById('bandeja-stats-bar');

  const total = state.actividades.length;
  const mins = state.actividades
    .filter((a) => a.estado !== 'cancelada')
    .reduce((acc, a) => acc + Number(a.duracion_minutos || 0), 0);
  const comp = state.actividades.filter((a) => a.estado === 'completada').length;

  const tasa = total ? Math.round((comp / total) * 100) : 0;
  statsBar.innerHTML = [
    ['Actividades', total],
    ['Completadas', comp],
    ['Tiempo registrado', `${(mins / 60).toFixed(1)} h`],
    ['Cumplimiento', `${tasa}%`],
  ]
    .map(([label, value]) => `<div class="stat-card"><small>${label}</small><b>${value}</b></div>`)
    .join('');

  if (total === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <p>No hay actividades en la bandeja con estos filtros.</p>
        <button class="btn btn-primary" type="button" onclick="openActivityModal()">+ Registrar primera actividad</button>
      </div>
    `;
    return;
  }

  list.innerHTML = state.actividades
    .map((act) => {
      const stars = act.calificacion ? `${'★'.repeat(act.calificacion)}${'☆'.repeat(5 - act.calificacion)}` : '';
      const nextBtn =
        act.estado !== 'completada'
          ? `<button class="btn btn-sm btn-outline text-success" onclick="quickEstado(${act.id}, 'completada')">✓ Completar</button>`
          : `<button class="btn btn-sm btn-outline" onclick="quickEstado(${act.id}, 'pendiente')">↺ Reabrir</button>`;

      return `
        <article class="activity-card is-${escapeHtml(act.estado)}" style="border-left-color: ${escapeHtml(act.categoria_color)}">
          <div class="activity-main">
            <div class="activity-badges">
              <span class="badge badge-cat" style="background:${escapeHtml(act.categoria_color)}">${escapeHtml(act.categoria_nombre)}</span>
              <span class="badge badge-estado-${escapeHtml(act.estado)}">${escapeHtml(ESTADO_LABELS[act.estado] || act.estado)}</span>
              <span class="badge badge-prio-${escapeHtml(act.prioridad)}">Prioridad ${escapeHtml(PRIO_LABELS[act.prioridad] || act.prioridad)}</span>
            </div>
            <h3 class="activity-title">${escapeHtml(act.titulo)}</h3>
            ${act.descripcion ? `<p class="activity-desc">${escapeHtml(act.descripcion)}</p>` : ''}
            <div class="activity-meta">
              <span>${icon('cal')}${escapeHtml(act.fecha)}</span>
              <span>${icon('clock')}${escapeHtml(act.hora_inicio || 'Sin hora')}</span>
              <span>${icon('timer')}${Number(act.duracion_minutos)} min</span>
              ${stars ? `<span>${stars}</span>` : ''}
            </div>
          </div>
          <div class="activity-actions">
            ${nextBtn}
            <button class="btn btn-sm btn-ghost" onclick="editActivity(${act.id})">Editar</button>
            <button class="btn btn-sm btn-ghost text-danger" onclick="deleteActivity(${act.id})">Eliminar</button>
          </div>
        </article>
      `;
    })
    .join('');
}

window.quickEstado = async function quickEstado(id, nuevoEstado) {
  try {
    await api(`/api/actividades/${id}/estado`, {
      method: 'PATCH',
      body: JSON.stringify({ estado: nuevoEstado }),
    });
    showToast(`Estado actualizado a "${ESTADO_LABELS[nuevoEstado]}".`);
    await loadActividades();
  } catch (err) {
    showToast(err.message, true);
  }
};

window.deleteActivity = async function deleteActivity(id) {
  if (!confirm('¿Eliminar esta actividad? El trigger SQL dejará constancia en la auditoría.')) return;
  try {
    await api(`/api/actividades/${id}`, { method: 'DELETE' });
    showToast('Actividad eliminada (auditada por trigger SQL).');
    await loadActividades();
  } catch (err) {
    showToast(err.message, true);
  }
};

window.editActivity = function editActivity(id) {
  const act = state.actividades.find((a) => a.id === id);
  if (!act) return;
  openActivityModal(act);
};

window.openActivityModal = function openActivityModal(act = null) {
  document.getElementById('modal-error').classList.add('hidden');
  document.getElementById('modal-title').textContent = act ? 'Editar actividad' : 'Nueva actividad';
  document.getElementById('act-id').value = act ? act.id : '';
  document.getElementById('act-titulo').value = act ? act.titulo : '';
  document.getElementById('act-categoria').value = act && act.categoria_id ? String(act.categoria_id) : '';
  document.getElementById('act-prioridad').value = act ? act.prioridad : 'media';
  document.getElementById('act-fecha').value = act ? act.fecha : todayIso();
  document.getElementById('act-hora').value = act && act.hora_inicio ? act.hora_inicio : '';
  document.getElementById('act-duracion').value = act ? act.duracion_minutos : 30;
  document.getElementById('act-estado').value = act ? act.estado : 'pendiente';
  document.getElementById('act-calificacion').value = act && act.calificacion ? String(act.calificacion) : '';
  document.getElementById('act-descripcion').value = act ? act.descripcion : '';

  document.getElementById('activity-modal').classList.remove('hidden');
};

function closeActivityModal() {
  document.getElementById('activity-modal').classList.add('hidden');
}

async function handleSaveActivity(e) {
  e.preventDefault();
  const errBox = document.getElementById('modal-error');
  errBox.classList.add('hidden');

  const id = document.getElementById('act-id').value;
  const payload = {
    titulo: document.getElementById('act-titulo').value,
    categoria_id: document.getElementById('act-categoria').value || null,
    prioridad: document.getElementById('act-prioridad').value,
    fecha: document.getElementById('act-fecha').value,
    hora_inicio: document.getElementById('act-hora').value || null,
    duracion_minutos: Number(document.getElementById('act-duracion').value),
    estado: document.getElementById('act-estado').value,
    calificacion: document.getElementById('act-calificacion').value || null,
    descripcion: document.getElementById('act-descripcion').value,
  };

  try {
    if (id) {
      await api(`/api/actividades/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      showToast('Actividad actualizada mediante procedimiento SQL.');
    } else {
      await api('/api/actividades', { method: 'POST', body: JSON.stringify(payload) });
      showToast('Actividad registrada mediante procedimiento SQL.');
    }
    closeActivityModal();
    await loadActividades();
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('hidden');
  }
}

async function handleQuickNewCategory() {
  const nombre = prompt('Nombre de la nueva categoría (mínimo 2 caracteres):');
  if (!nombre) return;
  const palette = ['#6366F1', '#10B981', '#F59E0B', '#EC4899', '#06B6D4', '#8B5CF6'];
  const color_hex = palette[Math.floor(Math.random() * palette.length)];
  try {
    const { categoria } = await api('/api/categorias', {
      method: 'POST',
      body: JSON.stringify({ nombre, color_hex }),
    });
    await loadCategorias();
    document.getElementById('act-categoria').value = String(categoria.id);
    showToast(`Categoría "${categoria.nombre}" creada.`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function loadDashboard() {
  const data = await api('/api/dashboard/resumen');
  const r = data.resumen;
  document.getElementById('db-engine-badge').textContent = data.motor_bd || 'PostgreSQL';

  document.getElementById('kpi-total').textContent = r.total_actividades;
  document.getElementById('kpi-hoy').textContent = `Hoy: ${data.hoy.actividades_hoy} actividades`;
  document.getElementById('kpi-completadas').textContent = r.completadas;
  document.getElementById('kpi-pendientes').textContent = `Pendientes: ${r.pendientes} | En curso: ${r.en_progreso}`;
  document.getElementById('kpi-tiempo').textContent = `${(Number(r.total_minutos) / 60).toFixed(1)} h`;
  document.getElementById('kpi-promedio').textContent = `Promedio: ${r.promedio_duracion} min`;
  document.getElementById('kpi-tasa').textContent = `${r.tasa_cumplimiento}%`;
  document.getElementById('kpi-progress').style.width = `${Math.min(Number(r.tasa_cumplimiento), 100)}%`;

  const minsHoy = Number(data.hoy.minutos_hoy || 0);
  const pctHoy = Math.min((minsHoy / 1440) * 100, 100);
  document.getElementById('daily-limit-text').textContent = `Has registrado ${minsHoy} / 1440 minutos hoy (${pctHoy.toFixed(1)}%).`;
  document.getElementById('daily-limit-bar').style.width = `${pctHoy}%`;

  renderCharts(data.por_categoria, data.ultimos_dias);
}

function renderCharts(porCategoria, ultimosDias) {
  if (typeof Chart === 'undefined') return;

  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  const textColor = isLight ? '#334155' : '#cbd5e1';
  const gridColor = isLight ? 'rgba(148,163,184,0.25)' : 'rgba(148,163,184,0.12)';

  if (state.charts.categorias) state.charts.categorias.destroy();
  if (state.charts.dias) state.charts.dias.destroy();

  const ctxCat = document.getElementById('chart-categorias').getContext('2d');
  state.charts.categorias = new Chart(ctxCat, {
    type: 'doughnut',
    data: {
      labels: porCategoria.length ? porCategoria.map((c) => c.categoria) : ['Sin datos'],
      datasets: [
        {
          data: porCategoria.length ? porCategoria.map((c) => c.minutos) : [1],
          backgroundColor: porCategoria.length ? porCategoria.map((c) => c.color_hex) : ['#475569'],
          borderWidth: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom', labels: { color: textColor } } },
    },
  });

  const ctxDias = document.getElementById('chart-dias').getContext('2d');
  state.charts.dias = new Chart(ctxDias, {
    type: 'bar',
    data: {
      labels: ultimosDias.map((d) => d.fecha.slice(5)),
      datasets: [
        {
          label: 'Minutos registrados',
          data: ultimosDias.map((d) => d.minutos),
          backgroundColor: '#6366f1',
          borderRadius: 8,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: textColor } } },
      scales: {
        x: { ticks: { color: textColor }, grid: { color: gridColor } },
        y: { beginAtZero: true, ticks: { color: textColor }, grid: { color: gridColor } },
      },
    },
  });
}

async function loadAuditoria() {
  const { auditoria } = await api('/api/dashboard/auditoria');
  const container = document.getElementById('audit-list');

  if (!auditoria.length) {
    container.innerHTML = '<div class="empty-state">Aún no hay eventos registrados en la auditoría.</div>';
    return;
  }

  container.innerHTML = auditoria
    .map(
      (ev) => `
      <div class="audit-item">
        <div>
          <span class="audit-accion audit-${escapeHtml(ev.accion)}">${escapeHtml(ev.accion)}</span>
          <strong style="margin-left:8px">${escapeHtml(ev.detalle)}</strong>
        </div>
        <small class="subtitle">${new Date(ev.fecha_evento).toLocaleString('es-CO')}</small>
      </div>
    `
    )
    .join('');
}

async function downloadReport(format) {
  const params = new URLSearchParams();
  const desde = document.getElementById('rep-desde').value;
  const hasta = document.getElementById('rep-hasta').value;
  const estado = document.getElementById('rep-estado').value;

  if (desde) params.set('fecha_inicio', desde);
  if (hasta) params.set('fecha_fin', hasta);
  if (estado && estado !== 'todos') params.set('estado', estado);

  const url = `/api/reportes/${format}?${params.toString()}`;
  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error('No se pudo generar el informe.');
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = `informe-actividades-${todayIso()}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objectUrl);
    showToast(`Informe ${format === 'xlsx' ? 'Excel' : 'PDF'} descargado.`);
  } catch (err) {
    showToast(err.message, true);
  }
}

function switchView(viewName) {
  state.currentView = viewName;

  document.querySelectorAll('.page-view').forEach((el) => el.classList.add('hidden'));
  document.getElementById(`view-${viewName}`).classList.remove('hidden');

  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  const meta = VIEW_META[viewName];
  document.getElementById('view-title').textContent = meta.title;
  document.getElementById('view-subtitle').textContent = meta.subtitle;

  if (viewName === 'bandeja') loadActividades();
  if (viewName === 'dashboard') loadDashboard();
  if (viewName === 'auditoria') loadAuditoria();
}

function wireEvents() {
  document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchAuthTab(btn.dataset.authTab));
  });

  document.getElementById('login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    loginWith(
      document.getElementById('login-correo').value,
      document.getElementById('login-password').value
    );
  });

  document.getElementById('btn-demo-login').addEventListener('click', () => {
    loginWith('demo@bitacora.app', 'Demo2026*');
  });

  document.getElementById('register-form').addEventListener('submit', handleRegister);

  document.getElementById('btn-logout-desktop').addEventListener('click', handleLogout);
  document.getElementById('btn-logout-mobile').addEventListener('click', handleLogout);
  document.getElementById('btn-theme-desktop').addEventListener('click', toggleTheme);
  document.getElementById('btn-theme-mobile').addEventListener('click', toggleTheme);

  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  document.getElementById('btn-new-activity').addEventListener('click', () => openActivityModal());
  document.getElementById('btn-mobile-add').addEventListener('click', () => openActivityModal());
  document.getElementById('btn-close-modal').addEventListener('click', closeActivityModal);
  document.getElementById('btn-cancel-modal').addEventListener('click', closeActivityModal);
  document.getElementById('activity-form').addEventListener('submit', handleSaveActivity);
  document.getElementById('btn-add-cat').addEventListener('click', handleQuickNewCategory);

  document.querySelectorAll('.quick-mins .mini-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('act-duracion').value = btn.dataset.mins;
    });
  });

  document.querySelectorAll('#quick-chips .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#quick-chips .chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      state.activeChip = chip.dataset.chip;
      loadActividades();
    });
  });

  ['filter-q', 'filter-categoria', 'filter-prioridad', 'filter-desde', 'filter-hasta'].forEach((id) => {
    document.getElementById(id).addEventListener('input', () => loadActividades());
  });

  document.getElementById('btn-clear-filters').addEventListener('click', () => {
    document.getElementById('filter-q').value = '';
    document.getElementById('filter-categoria').value = 'todas';
    document.getElementById('filter-prioridad').value = 'todas';
    document.getElementById('filter-desde').value = '';
    document.getElementById('filter-hasta').value = '';
    state.activeChip = 'todas';
    document.querySelectorAll('#quick-chips .chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.chip === 'todas');
    });
    loadActividades();
  });

  document.getElementById('btn-refresh-audit').addEventListener('click', loadAuditoria);
  document.getElementById('btn-download-pdf').addEventListener('click', () => downloadReport('pdf'));
  document.getElementById('btn-download-xlsx').addEventListener('click', () => downloadReport('xlsx'));
}

async function init() {
  applySavedTheme();
  wireEvents();
  try {
    const { user } = await api('/api/auth/me');
    state.user = user;
    await bootAuthenticatedApp();
  } catch {
    showAuthScreen();
  }
}

init();
