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

function getActiveHospital() {
  return state.hospitals.find(h => h.HOSPITAL_ID === state.activeHospitalId) || state.hospitals[0];
}

function renderHospitals() {
  const sel = document.getElementById('hospitalSelect');
  sel.innerHTML = state.hospitals
    .map(h => `<option value="${h.HOSPITAL_ID}" ${h.HOSPITAL_ID === state.activeHospitalId ? 'selected' : ''}>${h.HOSPITAL_NAME} (${h.HOSPITAL_ID})</option>`)
    .join('');
}

function fillConfigForm() {
  const h = getActiveHospital();
  const fields = [
    'HOSPITAL_ID','HOSPITAL_NAME','TAGLINE','HR_NAME','RMO_NAME',
    'QUALITY_MANAGER_NAME','DIRECTOR_NAME','ICN_NAME','BME_NAME',
    'PATHOLOGIST_NAME','RADIOLOGIST_NAME','PDF_FOLDER_ID'
  ];
  fields.forEach(k => {
    const el = document.getElementById('cfg_' + k);
    if (el) el.value = h[k] || '';
  });
}

function renderVault() {
  const q = (document.getElementById('searchInput').value || '').toLowerCase();
  const cat = document.getElementById('catFilter').value;
  const appF = document.getElementById('appraisalFilter').value;

  const filtered = state.employees.filter(e => {
    if (e.HOSPITAL_ID && e.HOSPITAL_ID !== state.activeHospitalId) return false;
    const hay = `${e.EMP_ID || ''} ${e.NAME_OF_EMPLOYEE || ''} ${e.POST || ''} ${e.DEPARTMENT || ''}`.toLowerCase();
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
  if (tabId === 'config') fillConfigForm();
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

function parseCsvLine(line) {
  const result = [];
  let cur = '', inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function renderBulkPreview() {
  const body = document.getElementById('bulkPreviewBody');
  body.innerHTML = state.bulkRows.map((r, idx) => {
    const ok = Boolean(r.NAME_OF_EMPLOYEE && r.DATE_OF_JOINING && r.POST);
    return `<tr>
      <td>${idx + 1}</td>
      <td>${r.NAME_OF_EMPLOYEE || ''}</td>
      <td>${r.POST || ''}</td>
      <td>${r.DATE_OF_JOINING || ''}</td>
      <td>${r.CATEGORY || classifyCategory(r.POST)}</td>
      <td><span class="badge ${ok ? 'badge-ok' : 'badge-warn'}">${ok ? 'Ready' : 'Missing Required'}</span></td>
    </tr>`;
  }).join('');
}

document.getElementById('downloadTemplateBtn').addEventListener('click', () => {
  const headers = [
    'HOSPITAL_ID','NAME_OF_EMPLOYEE','FATHERS_NAME','DATE_OF_BIRTH',
    'DATE_OF_JOINING','SALARY','EXPERIENCE','POST','CATEGORY',
    'DEPARTMENT','REGISTRATION_NO','EMAIL_ADDRESS','PHONE',
    'ADDRESS','CITY','STATE','PIN_CODE','QUALIFICATION','EMP_ID'
  ];
  const sampleRows = [
    [state.activeHospitalId,'Priya Sharma','Rajesh Sharma','1996-05-14','2024-03-01','24000','2 Years','Staff Nurse','Nurse / OT Technician','ICU','UPNC-45821','priya@example.com','9876543210','12 Civil Lines','Kanpur','Uttar Pradesh','208001','B.Sc Nursing',''],
    [state.activeHospitalId,'Dr. Amit Verma','Suresh Verma','1988-11-22','2022-06-15','95000','5 Years','RMO','Consultant / Doctor / RMO','Emergency','UPMC-77412','amit@example.com','9876543211','45 Kidwai Nagar','Kanpur','Uttar Pradesh','208011','MBBS','']
  ];
  const csv = [headers, ...sampleRows]
    .map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'HR_Bulk_Upload_Template.csv';
  a.click();
  URL.revokeObjectURL(a.href);
});

document.getElementById('csvFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const text = await file.text();
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return;
  const headers = parseCsvLine(lines[0]);
  state.bulkRows = lines.slice(1).map(line => {
    const vals = parseCsvLine(line);
    const obj = {};
    headers.forEach((h, i) => obj[h] = vals[i] || '');
    obj.HOSPITAL_ID = obj.HOSPITAL_ID || state.activeHospitalId;
    obj.CATEGORY = obj.CATEGORY || classifyCategory(obj.POST);
    return obj;
  });
  renderBulkPreview();
  document.getElementById('bulkStatus').textContent = `Loaded ${state.bulkRows.length} rows.`;
});

document.getElementById('enqueueBulkBtn').addEventListener('click', async () => {
  if (!state.bulkRows.length) return;
  if (API_URL.includes('REPLACE_WITH')) {
    state.bulkRows.forEach((r, i) => {
      r.EMP_ID = r.EMP_ID || 'EMP-' + String(state.employees.length + i + 1).padStart(4, '0');
      r.PDF_STATUS = 'Local Queued';
      state.employees.unshift(r);
    });
    renderVault();
    document.getElementById('bulkStatus').textContent = 'Added to local preview queue.';
    return;
  }
  const res = await fetch(API_URL, {
    method: 'POST',
    body: JSON.stringify({ action: 'bulkImport', records: state.bulkRows })
  });
  const data = await res.json();
  document.getElementById('bulkStatus').textContent = `Queued ${data.queued || 0} rows.`;
  await syncVault();
});

document.getElementById('runQueueBtn').addEventListener('click', async () => {
  if (API_URL.includes('REPLACE_WITH')) {
    document.getElementById('bulkStatus').textContent = 'Connect API_URL in assets/app.js to run server PDF queue.';
    return;
  }
  const res = await fetch(API_URL, {
    method: 'POST',
    body: JSON.stringify({ action: 'processQueue', batchSize: 10 })
  });
  const data = await res.json();
  document.getElementById('bulkStatus').textContent = `Processed ${data.processed || 0} PDFs.`;
  await syncVault();
});

document.querySelectorAll('.tab-btn').forEach(btn => btn.addEventListener('click', () => showTab(btn.dataset.tab)));
['searchInput', 'catFilter', 'appraisalFilter'].forEach(id => document.getElementById(id).addEventListener('input', renderVault));
document.getElementById('hospitalSelect').addEventListener('change', (e) => {
  state.activeHospitalId = e.target.value;
  fillConfigForm();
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

document.querySelectorAll('[data-list]').forEach(btn => {
  btn.addEventListener('click', () => {
    const type = btn.dataset.list;
    const h = getActiveHospital();
    const emps = state.employees.filter(e => (!e.HOSPITAL_ID || e.HOSPITAL_ID === state.activeHospitalId) && (e.POST || '').toUpperCase().includes(type));
    document.getElementById('staffListPrintArea').innerHTML = `
      <h3 style="margin-top:0;color:#b91c1c;">${h.HOSPITAL_NAME} — ${type} LIST</h3>
      <table>
        <thead><tr><th>#</th><th>EMP ID</th><th>Name</th><th>Post</th><th>Department</th><th>Qualification</th><th>Reg. No.</th></tr></thead>
        <tbody>${emps.map((e, i) => `<tr><td>${i+1}</td><td>${e.EMP_ID||'-'}</td><td>${e.NAME_OF_EMPLOYEE||'-'}</td><td>${e.POST||'-'}</td><td>${e.DEPARTMENT||'-'}</td><td>${e.QUALIFICATION||'-'}</td><td>${e.REGISTRATION_NO||'-'}</td></tr>`).join('') || '<tr><td colspan="7">No records found.</td></tr>'}</tbody>
      </table>
    `;
  });
});

document.getElementById('saveConfigBtn').addEventListener('click', () => {
  const h = getActiveHospital();
  const fields = [
    'HOSPITAL_ID','HOSPITAL_NAME','TAGLINE','HR_NAME','RMO_NAME',
    'QUALITY_MANAGER_NAME','DIRECTOR_NAME','ICN_NAME','BME_NAME',
    'PATHOLOGIST_NAME','RADIOLOGIST_NAME','PDF_FOLDER_ID'
  ];
  fields.forEach(k => { h[k] = document.getElementById('cfg_' + k).value.trim(); });
  state.activeHospitalId = h.HOSPITAL_ID || state.activeHospitalId;
  localStorage.setItem('hr_vault_cache', JSON.stringify(state));
  renderHospitals();
  document.getElementById('configStatus').textContent = 'Saved locally (sync with Hospital_Profiles sheet as needed).';
});

document.getElementById('allIdsBtn').addEventListener('click', () => {
  const h = getActiveHospital();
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

try {
  const cached = JSON.parse(localStorage.getItem('hr_vault_cache') || 'null');
  if (cached) Object.assign(state, cached);
} catch (_) {}
renderHospitals();
fillConfigForm();
renderVault();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
