// Replace with your deployed Google Apps Script Web App URL
const API_URL = 'https://script.google.com/macros/s/AKfycbyZkOI8oTQ2nrJTRlFbx4PaQkUWf4t-ve4jmgETEkZlzr3p9rcfQi27XqeovjtdZITCBg/exec';

const state = {
  employees: [],
  hospitals: [
    {
      HOSPITAL_ID: 'HOSP-001',
      HOSPITAL_NAME: 'Default Hospital',
      TAGLINE: 'Quality Healthcare Services',
      HR_NAME: '',
      RMO_NAME: '',
      QUALITY_MANAGER_NAME: '',
      DIRECTOR_NAME: '',
      ICN_NAME: '',
      BME_NAME: '',
      PATHOLOGIST_NAME: '',
      RADIOLOGIST_NAME: '',
      PDF_FOLDER_ID: ''
    }
  ],
  activeHospitalId: 'HOSP-001',
  bulkRows: []
};

function isAppraisalEligible(dojStr) {
  if (!dojStr) return false;
  const doj = new Date(dojStr);
  if (isNaN(doj)) return false;
  const eligible = new Date(doj);
  eligible.setFullYear(eligible.getFullYear() + 1);
  return new Date() >= eligible;
}

function getAppraisalDate(dojStr) {
  if (!dojStr) return '';
  const doj = new Date(dojStr);
  if (isNaN(doj)) return '';
  doj.setFullYear(doj.getFullYear() + 1);
  return doj.toISOString().slice(0, 10);
}

function classifyCategory(post) {
  const p = (post || '').toLowerCase();
  if (/consultant|doctor|rmo|surgeon|physician|mbbs|md|ms/.test(p)) return 'Consultant / Doctor / RMO';
  if (/nurse|gnm|bsc|ot tech|lab tech|pharm|radio|paramed/.test(p)) return 'Nurse / OT Technician';
  if (/admin|hr|quality|qm|billing|manager/.test(p)) return 'Administrator / HR / QM';
  return 'Support / Housekeeping / Trainee';
}

function renderHospitals() {
  const sel = document.getElementById('hospitalSelect');
  sel.innerHTML = state.hospitals
    .map(h => `<option value="${h.HOSPITAL_ID}" ${h.HOSPITAL_ID === state.activeHospitalId ? 'selected' : ''}>${h.HOSPITAL_NAME} (${h.HOSPITAL_ID})</option>`)
    .join('');
}

function renderVault() {
  const q = (document.getElementById('searchInput').value || '').toLowerCase();
  const cat = document.getElementById('catFilter').value;
  const appF = document.getElementById('appraisalFilter').value;

  const filtered = state.employees.filter(e => {
    if (e.HOSPITAL_ID && e.HOSPITAL_ID !== state.activeHospitalId) return false;
    const hay = `${e.EMP_ID} ${e.NAME_OF_EMPLOYEE} ${e.POST} ${e.DEPARTMENT || ''}`.toLowerCase();
    if (q && !hay.includes(q)) return false;
    const eCat = e.CATEGORY || classifyCategory(e.POST);
    if (cat && eCat !== cat) return false;
    const elig = isAppraisalEligible(e.DATE_OF_JOINING);
    if (appF === 'ELIGIBLE' && !elig) return false;
    if (appF === 'LOCKED' && elig) return false;
    return true;
  });

  const body = document.getElementById('vaultBody');
  if (!filtered.length) {
    body.innerHTML = '<tr><td colspan="8" style="color:#64748b;text-align:center;">No records found. Click Sync Vault or Add Employee.</td></tr>';
    return;
  }

  body.innerHTML = filtered.map(e => {
    const elig = isAppraisalEligible(e.DATE_OF_JOINING);
    return `<tr>
      <td><strong>${e.EMP_ID || '-'}</strong></td>
      <td>${e.NAME_OF_EMPLOYEE || '-'}</td>
      <td>${e.POST || '-'}</td>
      <td>${e.CATEGORY || classifyCategory(e.POST)}</td>
      <td>${e.DATE_OF_JOINING || '-'}</td>
      <td><span class="badge ${elig ? 'badge-ok' : 'badge-warn'}">${elig ? 'Eligible' : 'Locked till ' + getAppraisalDate(e.DATE_OF_JOINING)}</span></td>
      <td><span class="badge badge-muted">${e.PDF_STATUS || 'Pending'}</span></td>
      <td>
        ${e.PDF_DRIVE_URL ? `<a class="btn btn-sm btn-primary" href="${e.PDF_DRIVE_URL}" target="_blank">Open PDF</a>` : '<span style="font-size:12px;color:#64748b;">Queued</span>'}
      </td>
    </tr>`;
  }).join('');
}

function showTab(tabId) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById(`tab-${tabId}`).classList.remove('hidden');
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabId));
}

async function syncVault() {
  if (API_URL.includes('REPLACE_WITH')) {
    renderVault();
    return;
  }
  const res = await fetch(`${API_URL}?action=index`);
  const data = await res.json();
  if (data.ok) {
    state.employees = data.employees || [];
    if (data.hospitals && data.hospitals.length) state.hospitals = data.hospitals;
    localStorage.setItem('hr_vault_cache', JSON.stringify(state));
    renderHospitals();
    renderVault();
  }
}

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => showTab(btn.dataset.tab));
});

['searchInput', 'catFilter', 'appraisalFilter'].forEach(id => {
  document.getElementById(id).addEventListener('input', renderVault);
});

document.getElementById('hospitalSelect').addEventListener('change', (e) => {
  state.activeHospitalId = e.target.value;
  renderVault();
});

document.getElementById('syncBtn').addEventListener('click', syncVault);

document.getElementById('empForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const record = Object.fromEntries(fd.entries());
  record.HOSPITAL_ID = state.activeHospitalId;
  record.CATEGORY = classifyCategory(record.POST);
  record.APPRAISAL_ELIGIBLE_DATE = getAppraisalDate(record.DATE_OF_JOINING);
  document.getElementById('formStatus').textContent = 'Saving...';
  if (!API_URL.includes('REPLACE_WITH')) {
    await fetch(API_URL, {
      method: 'POST',
      body: JSON.stringify({ action: 'upsertEmployee', record })
    });
    await syncVault();
  } else {
    record.EMP_ID = 'EMP-' + String(state.employees.length + 1).padStart(4, '0');
    record.PDF_STATUS = 'Local Preview';
    state.employees.unshift(record);
    renderVault();
  }
  document.getElementById('formStatus').textContent = 'Saved & Queued!';
  e.target.reset();
});

document.getElementById('allIdsBtn').addEventListener('click', () => {
  const h = state.hospitals.find(x => x.HOSPITAL_ID === state.activeHospitalId) || state.hospitals[0];
  const emps = state.employees.filter(e => !e.HOSPITAL_ID || e.HOSPITAL_ID === state.activeHospitalId);
  const grid = document.getElementById('allIdsGrid');
  grid.innerHTML = emps.map(e => `
    <div class="id-card">
      <div style="border-bottom:2px solid #b91c1c;padding-bottom:4px;margin-bottom:6px;text-align:center;">
        <div style="font-weight:800;color:#b91c1c;">${h.HOSPITAL_NAME}</div>
        <div style="font-size:11px;font-weight:700;">IDENTITY CARD / पहचान पत्र</div>
      </div>
      <div style="font-size:13px;line-height:1.5;">
        <div><strong>ID:</strong> ${e.EMP_ID || '-'}</div>
        <div><strong>Name:</strong> ${e.NAME_OF_EMPLOYEE || '-'}</div>
        <div><strong>Post:</strong> ${e.POST || '-'}</div>
        <div><strong>Dept:</strong> ${e.DEPARTMENT || '-'}</div>
        <div><strong>DOJ:</strong> ${e.DATE_OF_JOINING || '-'}</div>
      </div>
    </div>
  `).join('') || '<p>No employees in selected hospital.</p>';
  showTab('all-ids');
});

document.getElementById('closeIdsBtn').addEventListener('click', () => showTab('vault'));

// Load cache & register SW
try {
  const cached = JSON.parse(localStorage.getItem('hr_vault_cache') || 'null');
  if (cached) Object.assign(state, cached);
} catch (_) {}
renderHospitals();
renderVault();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
