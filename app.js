// ==================== KONSTANTA PENYIMPANAN GANDA (LOCALSTORAGE + INDEXEDDB) ====================
const STORAGE_KEY = 'kesehatanKita_patients_v3';
const DRAFT_KEY = 'kesehatanKita_draftForm_v3';
const SETTINGS_KEY = 'kesehatanKita_settings_v3';
const IDB_NAME = 'KesehatanKitaDB_v3';
const IDB_STORE = 'stateStore';

const defaultSettings = {
  locationName: "Puskesmas Wedomartani",
  unitName: "Poli Umum & Posbindu",
  staffName: "Tim Kesehatan",
  sheetUrl: ""
};

const defaultRecords = [
  {
    id: 101,
    nik: "3404101405780001",
    status: "Sudah Diperiksa",
    nama: "Budi Santoso",
    tanggal_lahir: "1978-05-14",
    gender: "Laki-laki",
    alamat: "Jl. Kaliurang Km 10, Sleman",
    tb: 168,
    bb: 74,
    imt: 26.2,
    kategori_imt: "Gemuk",
    td: "145/95",
    kategori_td: "Tinggi",
    gds: 215,
    kategori_gds: "Tinggi",
    hb: 13.5,
    kategori_hb: "Normal",
    mata: "Menggunakan kacamata",
    ket_mata: "Minus ringan",
    telinga: "Normal / Bersih",
    ket_telinga: "",
    gigi: "Karies / Berlubang (Ya)",
    ket_gigi: "Geraham kanan"
  },
  {
    id: 102,
    nik: "3404106108920003",
    status: "Sudah Diperiksa",
    nama: "Siti Rahmawati",
    tanggal_lahir: "1992-08-21",
    gender: "Perempuan",
    alamat: "Dusun Pokoh, Wedomartani",
    tb: 158,
    bb: 53,
    imt: 21.2,
    kategori_imt: "Normal",
    td: "110/75",
    kategori_td: "Normal",
    gds: 105,
    kategori_gds: "Normal",
    hb: 10.8,
    kategori_hb: "Anemia Ringan",
    mata: "Tidak menggunakan kacamata",
    ket_mata: "",
    telinga: "Serumen (Ya)",
    ket_telinga: "Telinga kiri",
    gigi: "Sehat / Tidak Bermasalah",
    ket_gigi: ""
  },
  {
    id: 103,
    nik: "3404100211850004",
    status: "Belum Diperiksa",
    nama: "Ahmad Fauzi",
    tanggal_lahir: "1985-11-02",
    gender: "Laki-laki",
    alamat: "Perum Griya Taman Asri",
    tb: "",
    bb: "",
    imt: "",
    kategori_imt: "-",
    td: "",
    kategori_td: "-",
    gds: "",
    kategori_gds: "-",
    hb: "",
    kategori_hb: "-",
    mata: "Tidak menggunakan kacamata",
    ket_mata: "",
    telinga: "Normal / Bersih",
    ket_telinga: "",
    gigi: "Sehat / Tidak Bermasalah",
    ket_gigi: ""
  }
];

let records = [];
let appSettings = { ...defaultSettings };
let importDraftList = [];
let chartInstances = {};
let pendingDeleteIds = [];

// ==================== INDEXEDDB HELPER ====================
function openIDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject("No IDB");
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveToIDB(key, val) {
  try {
    const db = await openIDB();
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(val, key);
  } catch (e) {
    // Fallback aman ke localStorage
  }
}

async function loadFromIDB(key) {
  try {
    const db = await openIDB();
    return new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  } catch (e) {
    return null;
  }
}

function persistAllState(label = "Tersimpan Otomatis") {
  const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(appSettings));
  } catch (e) {}

  saveToIDB(STORAGE_KEY, records);
  saveToIDB(SETTINGS_KEY, appSettings);

  const autoText = document.getElementById('autosave-text');
  const lastSavedEl = document.getElementById('backup-last-saved');
  if (autoText) autoText.textContent = `${label} • ${nowStr}`;
  if (lastSavedEl) lastSavedEl.textContent = `Terakhir tersimpan: Pukul ${nowStr}`;
}

// ==================== INISIALISASI ====================
window.onload = async function () {
  updateDateDisplay();
  renderCalendarWeekStrip();
  setupExcelDropzone();

  const lsSettings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
  const idbSettings = await loadFromIDB(SETTINGS_KEY);
  appSettings = lsSettings || idbSettings || { ...defaultSettings };

  const lsRecords = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
  const idbRecords = await loadFromIDB(STORAGE_KEY);
  if (Array.isArray(lsRecords)) {
    records = lsRecords;
  } else if (Array.isArray(idbRecords)) {
    records = idbRecords;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } else {
    records = [...defaultRecords];
    persistAllState("Data Awal Siap");
  }

  applyWorkplaceProfileUI();
  updateSheetStatusUI();
  refreshAllViews();
  await restoreDraftFormIfAny();
};

window.addEventListener('beforeunload', () => saveDraftForm());

function updateDateDisplay() {
  const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  const now = new Date();
  document.getElementById('current-date-display').textContent = now.toLocaleDateString('id-ID', options);
  const monthBadge = document.getElementById('calendar-month-badge');
  if (monthBadge) {
    monthBadge.textContent = now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  }
}

function renderCalendarWeekStrip() {
  const container = document.getElementById('calendar-week-strip');
  if (!container) return;
  const today = new Date();
  const dayOfWeek = today.getDay(); // 0=Min..6=Sab
  const startOfWeek = new Date(today);
  startOfWeek.setDate(today.getDate() - dayOfWeek);

  const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  let html = '';
  for (let i = 0; i < 7; i++) {
    const d = new Date(startOfWeek);
    d.setDate(startOfWeek.getDate() + i);
    const isToday = d.toDateString() === today.toDateString();
    html += `
      <div class="flex flex-col items-center py-2 rounded-2xl ${isToday ? 'bg-brand-600 text-white shadow-md shadow-brand-600/25' : 'text-slate-600'}">
        <span class="text-[10px] font-medium ${isToday ? 'text-blue-100' : 'text-slate-400'}">${dayNames[i]}</span>
        <span class="text-xs font-bold mt-1">${d.getDate()}</span>
      </div>
    `;
  }
  container.innerHTML = html;
}

// ==================== DEKODER NIK INDONESIA (16 DIGIT) ====================
function decodeIndonesianNIK(rawNik) {
  const nik = String(rawNik || '').replace(/\D/g, '');
  if (nik.length !== 16) return { valid: false, nik };

  let day = parseInt(nik.substring(6, 8), 10);
  const month = parseInt(nik.substring(8, 10), 10);
  const year2 = parseInt(nik.substring(10, 12), 10);

  let gender = 'Laki-laki';
  if (day > 40) {
    gender = 'Perempuan';
    day -= 40;
  }

  if (day < 1 || day > 31 || month < 1 || month > 12) {
    return { valid: false, nik };
  }

  const currentYear2 = new Date().getFullYear() % 100;
  const fullYear = year2 <= currentYear2 ? 2000 + year2 : 1900 + year2;
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');

  return {
    valid: true,
    nik,
    tanggal_lahir: `${fullYear}-${mm}-${dd}`,
    gender
  };
}

function handleManualNIKInput() {
  const nikInput = document.getElementById('input-nik');
  const clean = nikInput.value.replace(/\D/g, '');
  nikInput.value = clean;

  document.getElementById('nik-length-hint').textContent = `${clean.length}/16`;
  const badge = document.getElementById('nik-decode-badge');
  const helper = document.getElementById('nik-helper-text');

  if (clean.length === 16) {
    const decoded = decodeIndonesianNIK(clean);
    if (decoded.valid) {
      document.getElementById('input-tgl-lahir').value = decoded.tanggal_lahir;
      document.getElementById('input-gender').value = decoded.gender;
      updateAgeField();
      badge.classList.remove('hidden');
      badge.textContent = `NIK Valid • ${decoded.gender}`;
      helper.textContent = `Tanggal lahir (${decoded.tanggal_lahir}) & jenis kelamin terisi otomatis dari NIK.`;
      helper.className = "text-[11px] text-emerald-600 font-semibold mt-1";

      // Cek apakah NIK sudah ada di database (jika bukan sedang mode edit pasien tsb)
      const editingId = Number(document.getElementById('editing-patient-id').value);
      const existing = records.find(r => r.nik === clean && r.id !== editingId);
      if (existing) {
        helper.textContent = `NIK ini sudah terdaftar atas nama "${existing.nama}".`;
        helper.className = "text-[11px] text-amber-600 font-semibold mt-1";
      }
    } else {
      badge.classList.add('hidden');
      helper.textContent = "Format tanggal pada NIK 16 digit tidak dikenali, silakan isi tanggal lahir manual.";
      helper.className = "text-[11px] text-amber-600 mt-1";
    }
  } else {
    badge.classList.add('hidden');
    helper.textContent = "Masukkan 16 digit NIK untuk membaca Tanggal Lahir & Jenis Kelamin otomatis.";
    helper.className = "text-[11px] text-slate-400 mt-1";
  }
}

// ==================== SHARED MEDICAL METRICS ENGINE ====================
function computeMedicalMetricsFromValues({ tb, bb, sistol, diastol, gds, hb }) {
  const tbNum = parseFloat(tb);
  const bbNum = parseFloat(bb);
  let imtVal = "";
  let katImt = "-";

  if (tbNum > 0 && bbNum > 0) {
    const tbM = tbNum / 100;
    imtVal = parseFloat((bbNum / (tbM * tbM)).toFixed(1));
    if (imtVal < 18.5) katImt = "Kurus";
    else if (imtVal <= 24.9) katImt = "Normal";
    else if (imtVal <= 26.9) katImt = "Gemuk";
    else katImt = "Obesitas";
  }

  const sis = parseInt(sistol, 10);
  const dia = parseInt(diastol, 10);
  let katTd = "-";
  if (sis > 0 && dia > 0) {
    if (sis >= 140 || dia >= 90) katTd = "Tinggi";
    else if (sis < 90 || dia < 60) katTd = "Hipotensi";
    else if (sis >= 121 || dia >= 81) katTd = "Pra-Hipertensi";
    else katTd = "Normal";
  }

  const gdsNum = parseFloat(gds);
  let katGds = "-";
  if (gdsNum > 0) {
    if (gdsNum >= 200) katGds = "Tinggi";
    else if (gdsNum < 70) katGds = "Rendah (<70)";
    else katGds = "Normal";
  }

  const hbNum = parseFloat(hb);
  let katHb = "-";
  if (hbNum > 0) {
    if (hbNum >= 12) katHb = "Normal";
    else if (hbNum >= 10) katHb = "Anemia Ringan";
    else katHb = "Anemia Berat";
  }

  return { imtVal, katImt, katTd, katGds, katHb };
}

function calculateMedicalMetrics() {
  const tb = document.getElementById('input-tb').value;
  const bb = document.getElementById('input-bb').value;
  const sistol = document.getElementById('input-sistol').value;
  const diastol = document.getElementById('input-diastol').value;
  const gds = document.getElementById('input-gds').value;
  const hb = document.getElementById('input-hb').value;

  const res = computeMedicalMetricsFromValues({ tb, bb, sistol, diastol, gds, hb });

  const displayImt = document.getElementById('display-imt');
  const badgeImt = document.getElementById('badge-imt');
  if (res.imtVal !== "") {
    displayImt.textContent = res.imtVal;
    const imtStyles = {
      "Kurus": "bg-amber-100 text-amber-700",
      "Normal": "bg-emerald-100 text-emerald-700",
      "Gemuk": "bg-orange-100 text-orange-700",
      "Obesitas": "bg-rose-100 text-rose-700"
    };
    badgeImt.className = `px-3 py-1 rounded-xl text-xs font-bold ${imtStyles[res.katImt] || 'bg-slate-100 text-slate-500'}`;
    badgeImt.textContent = res.katImt;
  } else {
    displayImt.textContent = "-";
    badgeImt.textContent = "Menunggu TB & BB";
    badgeImt.className = "px-3 py-1 rounded-xl text-xs font-bold bg-slate-100 text-slate-500";
  }

  const badgeTd = document.getElementById('badge-td');
  const tdStyles = {
    "Normal": "bg-emerald-100 text-emerald-700",
    "Pra-Hipertensi": "bg-amber-100 text-amber-700",
    "Tinggi": "bg-rose-100 text-rose-700",
    "Hipotensi": "bg-blue-100 text-blue-700"
  };
  badgeTd.textContent = res.katTd === "-" ? "Belum diisi" : res.katTd;
  badgeTd.className = `px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${tdStyles[res.katTd] || 'bg-slate-100 text-slate-500'}`;

  const badgeGds = document.getElementById('badge-gds');
  const gdsStyles = {
    "Normal": "bg-emerald-100 text-emerald-700",
    "Tinggi": "bg-rose-100 text-rose-700",
    "Rendah (<70)": "bg-amber-100 text-amber-700"
  };
  badgeGds.textContent = res.katGds;
  badgeGds.className = `px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${gdsStyles[res.katGds] || 'bg-slate-100 text-slate-500'}`;

  const badgeHb = document.getElementById('badge-hb');
  const hbStyles = {
    "Normal": "bg-emerald-100 text-emerald-700",
    "Anemia Ringan": "bg-amber-100 text-amber-700",
    "Anemia Berat": "bg-rose-100 text-rose-700"
  };
  badgeHb.textContent = res.katHb;
  badgeHb.className = `px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${hbStyles[res.katHb] || 'bg-slate-100 text-slate-500'}`;

  return res;
}

function updateAgeField() {
  const val = document.getElementById('input-tgl-lahir').value;
  if (!val) {
    document.getElementById('input-umur').value = "";
    return;
  }
  const birthDate = new Date(val);
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) age--;
  document.getElementById('input-umur').value = age >= 0 ? `${age} Tahun` : '-';
}

// ==================== AUTO-SAVE DRAFT FORM ====================
function saveDraftForm() {
  const draft = {
    editingId: document.getElementById('editing-patient-id').value,
    nik: document.getElementById('input-nik').value,
    nama: document.getElementById('input-nama').value,
    tgl_lahir: document.getElementById('input-tgl-lahir').value,
    gender: document.getElementById('input-gender').value,
    alamat: document.getElementById('input-alamat').value,
    tb: document.getElementById('input-tb').value,
    bb: document.getElementById('input-bb').value,
    sistol: document.getElementById('input-sistol').value,
    diastol: document.getElementById('input-diastol').value,
    gds: document.getElementById('input-gds').value,
    hb: document.getElementById('input-hb').value,
    mata: document.getElementById('input-mata').value,
    ket_mata: document.getElementById('input-ket-mata').value,
    telinga: document.getElementById('input-telinga').value,
    ket_telinga: document.getElementById('input-ket-telinga').value,
    gigi: document.getElementById('input-gigi').value,
    ket_gigi: document.getElementById('input-ket-gigi').value
  };

  const hasContent = draft.nik || draft.nama || draft.tgl_lahir || draft.alamat || draft.tb || draft.bb || draft.sistol || draft.gds || draft.hb;
  if (hasContent) {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    saveToIDB(DRAFT_KEY, draft);
    document.getElementById('nav-draft-dot').classList.remove('hidden');
  }
}

async function restoreDraftFormIfAny() {
  const lsDraft = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
  const idbDraft = await loadFromIDB(DRAFT_KEY);
  const draft = lsDraft || idbDraft;
  if (!draft) return;

  const hasContent = draft.nik || draft.nama || draft.tgl_lahir || draft.alamat || draft.tb || draft.bb || draft.sistol || draft.gds || draft.hb;
  if (!hasContent) return;

  document.getElementById('editing-patient-id').value = draft.editingId || "";
  document.getElementById('input-nik').value = draft.nik || "";
  document.getElementById('input-nama').value = draft.nama || "";
  document.getElementById('input-tgl-lahir').value = draft.tgl_lahir || "";
  if (draft.gender) document.getElementById('input-gender').value = draft.gender;
  document.getElementById('input-alamat').value = draft.alamat || "";
  document.getElementById('input-tb').value = draft.tb || "";
  document.getElementById('input-bb').value = draft.bb || "";
  document.getElementById('input-sistol').value = draft.sistol || "";
  document.getElementById('input-diastol').value = draft.diastol || "";
  document.getElementById('input-gds').value = draft.gds || "";
  document.getElementById('input-hb').value = draft.hb || "";
  if (draft.mata) document.getElementById('input-mata').value = draft.mata;
  document.getElementById('input-ket-mata').value = draft.ket_mata || "";
  if (draft.telinga) document.getElementById('input-telinga').value = draft.telinga;
  document.getElementById('input-ket-telinga').value = draft.ket_telinga || "";
  if (draft.gigi) document.getElementById('input-gigi').value = draft.gigi;
  document.getElementById('input-ket-gigi').value = draft.ket_gigi || "";

  if (draft.nik) handleManualNIKInput();
  updateAgeField();
  calculateMedicalMetrics();

  document.getElementById('nav-draft-dot').classList.remove('hidden');
  document.getElementById('draft-recovery-banner').classList.remove('hidden');
  document.getElementById('draft-recovery-desc').textContent =
    `Data isian ${draft.nama ? `untuk "${draft.nama}"` : "sebelumnya"} otomatis dipulihkan.`;
}

function clearDraftForm(notify = false) {
  localStorage.removeItem(DRAFT_KEY);
  saveToIDB(DRAFT_KEY, null);
  document.getElementById('health-form').reset();
  document.getElementById('editing-patient-id').value = "";
  document.getElementById('input-umur').value = "";
  document.getElementById('nik-length-hint').textContent = "0/16";
  document.getElementById('nik-decode-badge').classList.add('hidden');
  document.getElementById('form-mode-title').textContent = "Manual Input & Pemeriksaan Pasien";
  document.getElementById('form-editing-badge').classList.add('hidden');
  document.getElementById('nav-draft-dot').classList.add('hidden');
  document.getElementById('draft-recovery-banner').classList.add('hidden');
  calculateMedicalMetrics();
  if (notify) showToast("Form & draft berhasil dikosongkan.", "info");
}

// ==================== UPLOAD EXCEL / CSV & AUTO UPLOAD NIK ====================
function setupExcelDropzone() {
  const dz = document.getElementById('excel-dropzone');
  if (!dz) return;

  ['dragenter', 'dragover'].forEach(evt => {
    dz.addEventListener(evt, e => {
      e.preventDefault();
      dz.classList.add('dropzone-active');
    });
  });

  ['dragleave', 'drop'].forEach(evt => {
    dz.addEventListener(evt, e => {
      e.preventDefault();
      dz.classList.remove('dropzone-active');
    });
  });

  dz.addEventListener('drop', e => {
    const file = e.dataTransfer.files[0];
    if (file) parseSpreadsheetFile(file);
  });
}

function handleExcelOrCSVUpload(event) {
  const file = event.target.files[0];
  if (!file) return;
  parseSpreadsheetFile(file);
  event.target.value = "";
}

function parseSpreadsheetFile(file) {
  if (typeof XLSX === 'undefined') {
    showToast("Library Excel sedang dimuat, silakan coba beberapa detik lagi.", "warning");
    return;
  }

  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const data = new Uint8Array(e.target.result);
      const workbook = XLSX.read(data, { type: 'array', cellDates: true });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(firstSheet, { defval: "" });

      if (!rows || rows.length === 0) {
        showToast("File kosong atau tidak memiliki baris data.", "warning");
        return;
      }

      const parsed = rows.map(row => mapSpreadsheetRowToPatient(row)).filter(p => p.nama || p.nik);
      if (parsed.length === 0) {
        showToast("Kolom Nama / NIK tidak ditemukan. Pastikan baris pertama berisi judul kolom.", "warning");
        return;
      }

      importDraftList = parsed;
      renderImportPreview();
      showToast(`Berhasil membaca ${parsed.length} data pasien dari "${file.name}"!`, "success");
    } catch (err) {
      showToast("Gagal membaca file. Pastikan format .xlsx, .xls, atau .csv valid.", "warning");
    }
  };
  reader.readAsArrayBuffer(file);
}

function normalizeHeaderKey(key) {
  return String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getFieldByAliases(normalizedRow, aliases) {
  for (const alias of aliases) {
    if (normalizedRow[alias] !== undefined && normalizedRow[alias] !== "") {
      return normalizedRow[alias];
    }
  }
  return "";
}

function formatExcelDate(val) {
  if (!val) return "";
  if (val instanceof Date && !isNaN(val)) {
    return val.toISOString().slice(0, 10);
  }
  const str = String(val).trim();
  const ddmmyyyy = str.match(/^(\d{1,2})[\-\/](\d{1,2})[\-\/](\d{4})$/);
  if (ddmmyyyy) {
    return `${ddmmyyyy[3]}-${ddmmyyyy[2].padStart(2, '0')}-${ddmmyyyy[1].padStart(2, '0')}`;
  }
  if (/^\d{4}[\-\/]\d{1,2}[\-\/]\d{1,2}/.test(str)) {
    return str.slice(0, 10).replace(/\//g, '-');
  }
  return str;
}

function mapSpreadsheetRowToPatient(rawRow) {
  const norm = {};
  Object.keys(rawRow).forEach(k => {
    norm[normalizeHeaderKey(k)] = rawRow[k];
  });

  const rawNik = String(getFieldByAliases(norm, ['nik', 'noktp', 'nomorktp', 'ktp'])).replace(/\D/g, '');
  const nikInfo = decodeIndonesianNIK(rawNik);

  let nama = String(getFieldByAliases(norm, ['nama', 'namalengkap', 'namapasien', 'pasien'])).trim();
  let tgl = formatExcelDate(getFieldByAliases(norm, ['tanggallahir', 'tgllahir', 'lahir', 'dob']));
  let gender = String(getFieldByAliases(norm, ['jeniskelamin', 'jk', 'kelamin', 'gender', 'lp'])).trim();

  if (gender) {
    gender = /^p/i.test(gender) ? 'Perempuan' : 'Laki-laki';
  }

  // Auto-fill from NIK if missing
  if (nikInfo.valid) {
    if (!tgl) tgl = nikInfo.tanggal_lahir;
    if (!gender) gender = nikInfo.gender;
  }
  if (!gender) gender = 'Laki-laki';

  const alamat = String(getFieldByAliases(norm, ['alamat', 'alamatlengkap', 'domisili', 'dusun'])).trim();
  const tb = getFieldByAliases(norm, ['tb', 'tinggibadan', 'tbcm', 'tinggi']);
  const bb = getFieldByAliases(norm, ['bb', 'beratbadan', 'bbkg', 'berat']);
  const gds = getFieldByAliases(norm, ['gds', 'guladarah', 'guladarahsewaktu']);
  const hb = getFieldByAliases(norm, ['hb', 'hemoglobin']);

  let tdRaw = String(getFieldByAliases(norm, ['td', 'tekanandarah', 'tensi'])).trim();
  let sistol = getFieldByAliases(norm, ['sistol', 'sistolik']);
  let diastol = getFieldByAliases(norm, ['diastol', 'diastolik']);
  if (!sistol && tdRaw.includes('/')) {
    const parts = tdRaw.split('/');
    sistol = parts[0].replace(/\D/g, '');
    diastol = parts[1].replace(/\D/g, '');
  }
  const tdFormatted = (sistol && diastol) ? `${sistol}/${diastol}` : tdRaw;

  const mata = String(getFieldByAliases(norm, ['mata', 'hasilmata', 'penglihatan'])).trim() || "Tidak menggunakan kacamata";
  const telinga = String(getFieldByAliases(norm, ['telinga', 'serumen', 'hasiltelinga'])).trim() || "Normal / Bersih";
  const gigi = String(getFieldByAliases(norm, ['gigi', 'hasilgigi'])).trim() || "Sehat / Tidak Bermasalah";

  const metrics = computeMedicalMetricsFromValues({ tb, bb, sistol, diastol, gds, hb });
  const hasExam = Boolean((tb && bb) || tdFormatted || gds || hb);

  return {
    selected: true,
    nik: rawNik,
    nama: nama || (rawNik ? `Pasien ${rawNik.slice(-4)}` : ""),
    tanggal_lahir: tgl,
    gender,
    alamat,
    tb: tb ? parseFloat(tb) : "",
    bb: bb ? parseFloat(bb) : "",
    imt: metrics.imtVal,
    kategori_imt: metrics.katImt,
    td: tdFormatted,
    kategori_td: metrics.katTd,
    gds: gds ? parseFloat(gds) : "",
    kategori_gds: metrics.katGds,
    hb: hb ? parseFloat(hb) : "",
    kategori_hb: metrics.katHb,
    mata,
    ket_mata: "",
    telinga,
    ket_telinga: "",
    gigi,
    ket_gigi: "",
    status: hasExam ? "Sudah Diperiksa" : "Belum Diperiksa"
  };
}

// Auto Upload NIK (Paste / File)
function handleNIKFileUpload(event) {
  const file = event.target.files[0];
  if (!file) return;

  if (/\.(xlsx|xls)$/i.test(file.name)) {
    parseSpreadsheetFile(file);
    event.target.value = "";
    return;
  }

  const reader = new FileReader();
  reader.onload = function (e) {
    document.getElementById('batch-nik-textarea').value = e.target.result;
    processBatchNIKText();
  };
  reader.readAsText(file);
  event.target.value = "";
}

function processBatchNIKText() {
  const raw = document.getElementById('batch-nik-textarea').value.trim();
  if (!raw) {
    showToast("Tempel daftar NIK atau upload file NIK terlebih dahulu.", "warning");
    return;
  }

  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const parsed = [];

  lines.forEach(line => {
    // Jika satu baris berisi banyak NIK dipisah koma tanpa nama
    const nikMatches = line.match(/\b\d{16}\b/g);
    if (!nikMatches) return;

    if (nikMatches.length > 1) {
      nikMatches.forEach(nik => {
        const info = decodeIndonesianNIK(nik);
        parsed.push({
          selected: true,
          nik,
          nama: `Pasien NIK-${nik.slice(-4)}`,
          tanggal_lahir: info.valid ? info.tanggal_lahir : "",
          gender: info.valid ? info.gender : "Laki-laki",
          alamat: "",
          tb: "", bb: "", imt: "", kategori_imt: "-",
          td: "", kategori_td: "-", gds: "", kategori_gds: "-", hb: "", kategori_hb: "-",
          mata: "Tidak menggunakan kacamata", ket_mata: "",
          telinga: "Normal / Bersih", ket_telinga: "",
          gigi: "Sehat / Tidak Bermasalah", ket_gigi: "",
          status: "Belum Diperiksa"
        });
      });
    } else {
      const nik = nikMatches[0];
      const info = decodeIndonesianNIK(nik);
      const remainder = line.replace(nik, '').replace(/^[,;\t\-\s]+/, '').trim();
      const parts = remainder.split(/[,;\t]/).map(s => s.trim()).filter(Boolean);

      parsed.push({
        selected: true,
        nik,
        nama: parts[0] || `Pasien NIK-${nik.slice(-4)}`,
        tanggal_lahir: info.valid ? info.tanggal_lahir : "",
        gender: info.valid ? info.gender : "Laki-laki",
        alamat: parts[1] || "",
        tb: "", bb: "", imt: "", kategori_imt: "-",
        td: "", kategori_td: "-", gds: "", kategori_gds: "-", hb: "", kategori_hb: "-",
        mata: "Tidak menggunakan kacamata", ket_mata: "",
        telinga: "Normal / Bersih", ket_telinga: "",
        gigi: "Sehat / Tidak Bermasalah", ket_gigi: "",
        status: "Belum Diperiksa"
      });
    }
  });

  if (parsed.length === 0) {
    showToast("Tidak ditemukan NIK 16 digit yang valid.", "warning");
    return;
  }

  importDraftList = parsed;
  renderImportPreview();
  showToast(`Berhasil memproses ${parsed.length} NIK otomatis!`, "success");
}

function simulateExcelImport() {
  importDraftList = [
    mapSpreadsheetRowToPatient({
      NIK: "3404101203820005",
      "Nama Lengkap": "Hendra Wijaya",
      Alamat: "Dusun Krapyak, Wedomartani",
      TB: 170, BB: 68, TD: "120/80", GDS: 112, HB: 14.1,
      Mata: "Tidak menggunakan kacamata", Telinga: "Normal / Bersih", Gigi: "Sehat / Tidak Bermasalah"
    }),
    mapSpreadsheetRowToPatient({
      NIK: "3404106509950002",
      "Nama Lengkap": "Nurul Hidayah",
      Alamat: "Jl. Candi Gebang No. 8",
      TB: 156, BB: 50, TD: "110/70", GDS: 98, HB: 11.2,
      Mata: "Menggunakan kacamata", Telinga: "Serumen (Ya)", Gigi: "Karies / Berlubang (Ya)"
    }),
    mapSpreadsheetRowToPatient({
      NIK: "3404100412690001",
      "Nama Lengkap": "Slamet Riyadi",
      Alamat: "Perum Puri Domas Blok B2"
    })
  ];
  renderImportPreview();
  showToast("Simulasi import Excel berhasil dimuat (3 pasien)!", "success");
}

function renderImportPreview() {
  const section = document.getElementById('import-preview-section');
  const tbody = document.getElementById('import-preview-body');
  document.getElementById('import-count').textContent = importDraftList.length;

  if (importDraftList.length === 0) {
    section.classList.add('hidden');
    return;
  }

  section.classList.remove('hidden');
  tbody.innerHTML = importDraftList.map((item, idx) => `
    <tr>
      <td class="py-2.5 px-2.5 text-center">
        <input type="checkbox" ${item.selected ? 'checked' : ''} onchange="importDraftList[${idx}].selected = this.checked" class="rounded border-slate-300" />
      </td>
      <td class="py-2.5 px-2.5">
        <input type="text" maxlength="16" value="${item.nik}" oninput="importDraftList[${idx}].nik = this.value" placeholder="16 digit NIK"
          class="w-36 bg-surface px-2 py-1.5 rounded-lg border border-slate-200 text-xs font-mono" />
      </td>
      <td class="py-2.5 px-2.5">
        <input type="text" value="${item.nama}" oninput="importDraftList[${idx}].nama = this.value"
          class="w-40 bg-surface px-2 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold" />
      </td>
      <td class="py-2.5 px-2.5">
        <input type="date" value="${item.tanggal_lahir}" onchange="importDraftList[${idx}].tanggal_lahir = this.value"
          class="bg-surface px-2 py-1 rounded-lg border border-slate-200 text-[11px] mb-1 block" />
        <span class="text-[10px] font-semibold text-slate-500">${item.gender}</span>
      </td>
      <td class="py-2.5 px-2.5">
        <input type="text" value="${item.alamat}" oninput="importDraftList[${idx}].alamat = this.value" placeholder="Alamat..."
          class="w-40 bg-surface px-2 py-1.5 rounded-lg border border-slate-200 text-xs" />
      </td>
      <td class="py-2.5 px-2.5 text-[11px]">
        ${item.status === 'Sudah Diperiksa'
          ? `<span class="text-emerald-700 font-semibold">IMT:${item.imt || '-'} | TD:${item.td || '-'} | GDS:${item.gds || '-'} | HB:${item.hb || '-'}</span>`
          : `<span class="text-amber-600 font-semibold">Belum Diperiksa</span>`}
      </td>
      <td class="py-2.5 px-2.5 text-center">
        <button type="button" onclick="removeImportRow(${idx})" class="text-rose-500 hover:text-rose-700 p-1">
          <i class="ph-bold ph-x"></i>
        </button>
      </td>
    </tr>
  `).join('');
}

function addEmptyImportRow() {
  importDraftList.push({
    selected: true, nik: "", nama: "", tanggal_lahir: "", gender: "Laki-laki", alamat: "",
    tb: "", bb: "", imt: "", kategori_imt: "-", td: "", kategori_td: "-",
    gds: "", kategori_gds: "-", hb: "", kategori_hb: "-",
    mata: "Tidak menggunakan kacamata", ket_mata: "",
    telinga: "Normal / Bersih", ket_telinga: "",
    gigi: "Sehat / Tidak Bermasalah", ket_gigi: "",
    status: "Belum Diperiksa"
  });
  renderImportPreview();
}

function removeImportRow(idx) {
  importDraftList.splice(idx, 1);
  renderImportPreview();
}

function clearImportPreview() {
  importDraftList = [];
  renderImportPreview();
}

function saveImportedRecords() {
  const chosen = importDraftList.filter(i => i.selected && (i.nama.trim() || i.nik.trim()));
  if (chosen.length === 0) {
    showToast("Pilih minimal satu data pasien yang valid.", "warning");
    return;
  }

  const newPatients = chosen.map((item, idx) => {
    const cleanCopy = { ...item };
    delete cleanCopy.selected;
    cleanCopy.id = Date.now() + idx;
    return cleanCopy;
  });

  records = [...newPatients, ...records];
  persistAllState("Import Excel/NIK Tersimpan");
  clearImportPreview();
  document.getElementById('batch-nik-textarea').value = "";
  refreshAllViews();
  showToast(`${newPatients.length} data pasien berhasil diinput otomatis ke website!`, "success");
  switchTab('tabel');
}

function downloadExcelTemplate() {
  if (typeof XLSX === 'undefined') {
    showToast("Library Excel belum siap.", "warning");
    return;
  }
  const templateRows = [
    {
      "NIK": "3404101505850002",
      "Nama Lengkap": "Contoh Pasien",
      "Tanggal Lahir": "1985-05-15",
      "Jenis Kelamin": "Laki-laki",
      "Alamat": "Jl. Merpati No. 10, Wedomartani",
      "TB": 168,
      "BB": 65,
      "TD": "120/80",
      "GDS": 110,
      "HB": 13.5,
      "Mata": "Tidak menggunakan kacamata",
      "Telinga": "Normal / Bersih",
      "Gigi": "Sehat / Tidak Bermasalah"
    }
  ];
  const ws = XLSX.utils.json_to_sheet(templateRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Template_Pasien");
  XLSX.writeFile(wb, "Template_Kesehatan_Kita.xlsx");
  showToast("Template Excel (.xlsx) berhasil diunduh!", "success");
}

// ==================== MANUAL INPUT & EDIT PASIEN ====================
function startExaminePatient(id) {
  const patient = records.find(r => r.id === id);
  if (!patient) return;

  document.getElementById('editing-patient-id').value = patient.id;
  document.getElementById('input-nik').value = patient.nik || "";
  document.getElementById('input-nama').value = patient.nama || "";
  document.getElementById('input-tgl-lahir').value = (patient.tanggal_lahir && patient.tanggal_lahir !== "-") ? patient.tanggal_lahir : "";
  document.getElementById('input-gender').value = patient.gender || "Laki-laki";
  document.getElementById('input-alamat').value = (patient.alamat && patient.alamat !== "-") ? patient.alamat : "";
  document.getElementById('input-tb').value = patient.tb || "";
  document.getElementById('input-bb').value = patient.bb || "";

  if (patient.td && String(patient.td).includes('/')) {
    const [sis, dia] = String(patient.td).split('/');
    document.getElementById('input-sistol').value = sis;
    document.getElementById('input-diastol').value = dia;
  } else {
    document.getElementById('input-sistol').value = "";
    document.getElementById('input-diastol').value = "";
  }

  document.getElementById('input-gds').value = patient.gds || "";
  document.getElementById('input-hb').value = patient.hb || "";
  document.getElementById('input-mata').value = patient.mata || "Tidak menggunakan kacamata";
  document.getElementById('input-ket-mata').value = patient.ket_mata || "";
  document.getElementById('input-telinga').value = patient.telinga || "Normal / Bersih";
  document.getElementById('input-ket-telinga').value = patient.ket_telinga || "";
  document.getElementById('input-gigi').value = patient.gigi || "Sehat / Tidak Bermasalah";
  document.getElementById('input-ket-gigi').value = patient.ket_gigi || "";

  document.getElementById('form-mode-title').textContent = `Pemeriksaan: ${patient.nama}`;
  document.getElementById('form-editing-badge').classList.remove('hidden');

  if (patient.nik) handleManualNIKInput();
  updateAgeField();
  calculateMedicalMetrics();
  saveDraftForm();
  switchTab('input');
}

async function handleFormSubmit(e) {
  e.preventDefault();
  const metrics = calculateMedicalMetrics();
  const editingId = Number(document.getElementById('editing-patient-id').value);

  const sistol = document.getElementById('input-sistol').value;
  const diastol = document.getElementById('input-diastol').value;

  const recordData = {
    id: editingId || Date.now(),
    nik: document.getElementById('input-nik').value.trim(),
    status: "Sudah Diperiksa",
    nama: document.getElementById('input-nama').value.trim(),
    tanggal_lahir: document.getElementById('input-tgl-lahir').value,
    gender: document.getElementById('input-gender').value,
    alamat: document.getElementById('input-alamat').value.trim(),
    tb: parseFloat(document.getElementById('input-tb').value),
    bb: parseFloat(document.getElementById('input-bb').value),
    imt: metrics.imtVal,
    kategori_imt: metrics.katImt,
    td: `${sistol}/${diastol}`,
    kategori_td: metrics.katTd,
    gds: parseFloat(document.getElementById('input-gds').value),
    kategori_gds: metrics.katGds,
    hb: parseFloat(document.getElementById('input-hb').value),
    kategori_hb: metrics.katHb,
    mata: document.getElementById('input-mata').value,
    ket_mata: document.getElementById('input-ket-mata').value.trim(),
    telinga: document.getElementById('input-telinga').value,
    ket_telinga: document.getElementById('input-ket-telinga').value.trim(),
    gigi: document.getElementById('input-gigi').value,
    ket_gigi: document.getElementById('input-ket-gigi').value.trim()
  };

  if (editingId) {
    const idx = records.findIndex(r => r.id === editingId);
    if (idx !== -1) records[idx] = recordData;
    else records.unshift(recordData);
  } else {
    records.unshift(recordData);
  }

  persistAllState("Pemeriksaan Tersimpan");
  clearDraftForm(false);

  if (appSettings.sheetUrl) {
    try {
      await fetch(appSettings.sheetUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(recordData)
      });
      showToast("Data tersimpan & terkirim ke Google Sheets!", "success");
    } catch (err) {
      showToast("Tersimpan di perangkat, gagal kirim ke Google Sheets.", "warning");
    }
  } else {
    showToast(`Data pemeriksaan "${recordData.nama}" berhasil disimpan!`, "success");
  }

  refreshAllViews();
  switchTab('tabel');
}

// ==================== HAPUS DATA ====================
function promptDeleteSinglePatient(id) {
  const patient = records.find(r => r.id === id);
  if (!patient) return;
  pendingDeleteIds = [id];
  document.getElementById('delete-modal-desc').textContent = `Hapus data atas nama "${patient.nama}"?`;
  document.getElementById('delete-modal').classList.remove('hidden');
}

function confirmDeleteSelectedOrAll() {
  const checkedBoxes = Array.from(document.querySelectorAll('.patient-row-checkbox:checked'));
  if (checkedBoxes.length === 0) {
    showToast("Centang nama pasien yang ingin dihapus terlebih dahulu.", "warning");
    return;
  }
  pendingDeleteIds = checkedBoxes.map(cb => Number(cb.value));
  document.getElementById('delete-modal-desc').textContent = `Hapus ${pendingDeleteIds.length} data pasien terpilih?`;
  document.getElementById('delete-modal').classList.remove('hidden');
}

function closeDeleteModal() {
  document.getElementById('delete-modal').classList.add('hidden');
  pendingDeleteIds = [];
}

document.getElementById('confirm-delete-btn').addEventListener('click', function () {
  if (pendingDeleteIds.length > 0) {
    const count = pendingDeleteIds.length;
    records = records.filter(r => !pendingDeleteIds.includes(r.id));
    persistAllState("Data Dihapus");
    refreshAllViews();
    showToast(`${count} data pasien berhasil dihapus.`, "success");
  }
  closeDeleteModal();
});

function toggleSelectAllPatients(masterCb) {
  document.querySelectorAll('.patient-row-checkbox').forEach(cb => {
    cb.checked = masterCb.checked;
  });
}

// ==================== NAVIGASI TAB ====================
function switchTab(tabName) {
  const views = ['dashboard', 'import', 'input', 'tabel', 'laporan'];
  views.forEach(v => {
    document.getElementById(`view-${v}`).classList.add('hidden');
    const btn = document.getElementById(`nav-${v}`);
    if (btn) {
      btn.classList.remove('bg-white', 'text-brand-600', 'shadow-md');
      btn.classList.add('text-white/80');
    }
  });

  document.getElementById(`view-${tabName}`).classList.remove('hidden');
  const activeBtn = document.getElementById(`nav-${tabName}`);
  if (activeBtn) {
    activeBtn.classList.remove('text-white/80');
    activeBtn.classList.add('bg-white', 'text-brand-600', 'shadow-md');
  }

  if (tabName === 'laporan' || tabName === 'dashboard') {
    renderAllCharts();
  }
}

// ==================== RENDER KPI, TABEL, ANTREAN & GRAFIK ====================
function refreshAllViews() {
  updateKPIs();
  renderRecentTable();
  renderFullTable();
  renderSidebarQueue();
  renderAllCharts();
}

function updateKPIs() {
  const total = records.length;
  const examined = records.filter(r => r.status === "Sudah Diperiksa" || r.td);
  const exCount = examined.length;
  const belumCount = total - exCount;

  const tdTinggi = examined.filter(r => r.kategori_td === 'Tinggi' || r.kategori_td === 'Pra-Hipertensi').length;
  const gdsTinggi = examined.filter(r => r.kategori_gds === 'Tinggi').length;
  const anemia = examined.filter(r => r.kategori_hb === 'Anemia Ringan' || r.kategori_hb === 'Anemia Berat').length;
  const riskPatients = examined.filter(r =>
    r.kategori_td === 'Tinggi' || r.kategori_gds === 'Tinggi' ||
    r.kategori_hb === 'Anemia Ringan' || r.kategori_hb === 'Anemia Berat'
  ).length;

  document.getElementById('kpi-total').textContent = total;
  document.getElementById('profile-total-count').textContent = total;
  document.getElementById('kpi-belum-periksa').textContent = `${belumCount} belum periksa`;

  document.getElementById('kpi-examined').textContent = exCount;
  document.getElementById('kpi-examined-pct').textContent = total ? `${Math.round((exCount / total) * 100)}% selesai` : '0% selesai';

  document.getElementById('kpi-risk').textContent = riskPatients;
  document.getElementById('kpi-risk-detail').textContent = `TD: ${tdTinggi} | GDS: ${gdsTinggi} | HB: ${anemia}`;

  document.getElementById('donut-td-tinggi').textContent = tdTinggi;
  document.getElementById('donut-gds-tinggi').textContent = gdsTinggi;
  document.getElementById('donut-anemia').textContent = anemia;

  const tdNormPct = exCount ? Math.round((examined.filter(r => r.kategori_td === 'Normal').length / exCount) * 100) : 0;
  const gdsNormPct = exCount ? Math.round((examined.filter(r => r.kategori_gds === 'Normal').length / exCount) * 100) : 0;
  const hbNormPct = exCount ? Math.round((examined.filter(r => r.kategori_hb === 'Normal').length / exCount) * 100) : 0;
  const fisikNormPct = exCount ? Math.round((examined.filter(r =>
    (r.gigi || '').includes('Sehat') && (r.telinga || '').includes('Normal')
  ).length / exCount) * 100) : 0;

  document.getElementById('prog-td-text').textContent = `${tdNormPct}%`;
  document.getElementById('prog-td-bar').style.width = `${tdNormPct}%`;
  document.getElementById('prog-gds-text').textContent = `${gdsNormPct}%`;
  document.getElementById('prog-gds-bar').style.width = `${gdsNormPct}%`;
  document.getElementById('prog-hb-text').textContent = `${hbNormPct}%`;
  document.getElementById('prog-hb-bar').style.width = `${hbNormPct}%`;
  document.getElementById('prog-fisik-text').textContent = `${fisikNormPct}%`;
  document.getElementById('prog-fisik-bar').style.width = `${fisikNormPct}%`;
}

function renderSidebarQueue() {
  const container = document.getElementById('sidebar-queue-list');
  if (!container) return;
  const pending = records.filter(r => r.status !== "Sudah Diperiksa" && !r.td).slice(0, 4);
  if (pending.length === 0) {
    container.innerHTML = `<p class="text-[11px] text-slate-400 py-2">Semua pasien sudah diperiksa.</p>`;
    return;
  }
  container.innerHTML = pending.map(p => `
    <div class="flex items-center justify-between p-2.5 rounded-xl bg-surface hover:bg-brand-50/60 transition-all">
      <div class="min-w-0 pr-2">
        <div class="font-bold text-slate-800 truncate">${p.nama}</div>
        <div class="text-[10px] text-slate-400 truncate">${p.nik || p.alamat || 'Menunggu periksa'}</div>
      </div>
      <button onclick="startExaminePatient(${p.id})" class="px-2.5 py-1 rounded-lg bg-brand-600 text-white text-[10px] font-bold shrink-0 hover:bg-brand-700">Periksa</button>
    </div>
  `).join('');
}

function getStatusBadge(label) {
  if (!label || label === '-') return '<span class="text-slate-300 text-xs">-</span>';
  const lower = String(label).toLowerCase();
  if (lower.includes('normal') || lower.includes('sehat') || lower === 'sudah diperiksa') {
    return `<span class="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-emerald-50 text-emerald-700">${label}</span>`;
  }
  if (lower.includes('ringan') || lower.includes('kurus') || lower.includes('gemuk') || lower.includes('pra-') || lower === 'belum diperiksa') {
    return `<span class="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-amber-50 text-amber-700">${label}</span>`;
  }
  if (lower.includes('tinggi') || lower.includes('berat') || lower.includes('obesitas') || lower.includes('karies') || lower.includes('gangguan')) {
    return `<span class="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-rose-50 text-rose-700">${label}</span>`;
  }
  return `<span class="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-blue-50 text-brand-700">${label}</span>`;
}

function renderRecentTable() {
  const tbody = document.getElementById('recent-table-body');
  const slice = records.slice(0, 5);
  if (slice.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="py-6 text-center text-slate-400 text-xs">Belum ada data pasien.</td></tr>`;
    return;
  }

  tbody.innerHTML = slice.map(r => {
    const isDone = r.status === "Sudah Diperiksa" || r.td;
    return `
      <tr class="hover:bg-surface/60 transition-colors">
        <td class="py-3 px-3">
          <div class="font-bold text-slate-800">${r.nama}</div>
          <div class="text-[11px] text-slate-400 font-mono">${r.nik || r.alamat || '-'}</div>
        </td>
        <td class="py-3 px-3">${getStatusBadge(isDone ? "Sudah Diperiksa" : "Belum Diperiksa")}</td>
        <td class="py-3 px-3">
          ${isDone ? `<div class="font-semibold text-xs">${r.imt}</div>${getStatusBadge(r.kategori_imt)}` : '<span class="text-xs text-slate-400">-</span>'}
        </td>
        <td class="py-3 px-3 text-xs">
          ${isDone ? `TD: <strong>${r.td}</strong> | GDS: <strong>${r.gds}</strong> | HB: <strong>${r.hb}</strong>` : '<span class="text-slate-400">Menunggu</span>'}
        </td>
        <td class="py-3 px-3 text-right">
          <div class="inline-flex items-center gap-1.5">
            <button onclick="startExaminePatient(${r.id})" class="px-2.5 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-600 text-brand-600 hover:text-white text-xs font-bold transition-all">
              ${isDone ? 'Edit' : 'Isi Periksa'}
            </button>
            <button onclick="promptDeleteSinglePatient(${r.id})" class="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white transition-all" title="Hapus">
              <i class="ph-bold ph-trash text-sm"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function renderFullTable() {
  const tbody = document.getElementById('full-table-body');
  const filter = document.getElementById('filter-kategori').value;
  const search = document.getElementById('global-search').value.toLowerCase();

  const filtered = records.filter(r => {
    const matchSearch = (r.nama || "").toLowerCase().includes(search) ||
      (r.nik || "").toLowerCase().includes(search) ||
      (r.alamat || "").toLowerCase().includes(search);
    if (!matchSearch) return false;

    const isDone = r.status === "Sudah Diperiksa" || r.td;
    if (filter === 'BELUM_PERIKSA') return !isDone;
    if (filter === 'SUDAH_PERIKSA') return isDone;
    if (filter === 'TD_TINGGI') return r.kategori_td === 'Tinggi' || r.kategori_td === 'Pra-Hipertensi';
    if (filter === 'GDS_TINGGI') return r.kategori_gds === 'Tinggi';
    if (filter === 'ANEMIA') return r.kategori_hb === 'Anemia Ringan' || r.kategori_hb === 'Anemia Berat';
    if (filter === 'GIGI_MASALAH') return (r.gigi || '').includes('Karies') || (r.gigi || '').includes('Karang');
    if (filter === 'KACAMATA') return r.mata === 'Menggunakan kacamata';
    return true;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="py-8 text-center text-slate-400">Tidak ada data pasien yang cocok.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(r => {
    const isDone = r.status === "Sudah Diperiksa" || r.td;
    return `
      <tr class="hover:bg-surface/60 transition-colors">
        <td class="py-3.5 px-3 text-center">
          <input type="checkbox" value="${r.id}" class="patient-row-checkbox rounded border-slate-300" />
        </td>
        <td class="py-3.5 px-3">
          <div class="font-bold text-slate-800">${r.nama}</div>
          <div class="text-[11px] text-slate-400 font-mono">${r.nik || 'Tanpa NIK'}</div>
          <div class="text-[10px] text-slate-400">Lahir: ${r.tanggal_lahir || '-'}</div>
        </td>
        <td class="py-3.5 px-3 text-xs max-w-[160px]">
          <div>${r.alamat || '-'}</div>
          <div class="text-[10px] font-semibold text-brand-600 mt-0.5">${r.gender || '-'}</div>
        </td>
        <td class="py-3.5 px-3">${getStatusBadge(isDone ? "Sudah Diperiksa" : "Belum Diperiksa")}</td>
        <td class="py-3.5 px-3">
          ${isDone ? `<div class="text-xs font-medium">${r.tb}cm / ${r.bb}kg</div><div class="mt-0.5">${getStatusBadge(`${r.imt} (${r.kategori_imt})`)}</div>` : '<span class="text-xs text-slate-400">-</span>'}
        </td>
        <td class="py-3.5 px-3 text-xs space-y-1">
          ${isDone ? `
            <div>TD: <strong>${r.td}</strong> ${getStatusBadge(r.kategori_td)}</div>
            <div>GDS: <strong>${r.gds}</strong> ${getStatusBadge(r.kategori_gds)}</div>
            <div>HB: <strong>${r.hb}</strong> ${getStatusBadge(r.kategori_hb)}</div>
          ` : '<span class="text-slate-400">Menunggu periksa</span>'}
        </td>
        <td class="py-3.5 px-3 text-[11px] space-y-0.5">
          ${isDone ? `
            <div><strong>Mata:</strong> ${r.mata}${r.ket_mata ? ` (${r.ket_mata})` : ''}</div>
            <div><strong>Telinga:</strong> ${r.telinga}${r.ket_telinga ? ` (${r.ket_telinga})` : ''}</div>
            <div><strong>Gigi:</strong> ${r.gigi}${r.ket_gigi ? ` (${r.ket_gigi})` : ''}</div>
          ` : '-'}
        </td>
        <td class="py-3.5 px-3 text-right">
          <div class="inline-flex items-center gap-1.5">
            <button onclick="startExaminePatient(${r.id})" class="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-sm transition-all">
              ${isDone ? 'Edit' : 'Isi Periksa'}
            </button>
            <button onclick="promptDeleteSinglePatient(${r.id})" class="p-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white transition-all" title="Hapus">
              <i class="ph-bold ph-trash text-sm"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function handleSearch() {
  renderFullTable();
}

// ==================== GRAFIK CHART.JS ====================
function createOrUpdateChart(canvasId, config) {
  const ctx = document.getElementById(canvasId);
  if (!ctx || typeof Chart === 'undefined') return;
  if (chartInstances[canvasId]) {
    chartInstances[canvasId].destroy();
  }
  chartInstances[canvasId] = new Chart(ctx, config);
}

function renderAllCharts() {
  const examined = records.filter(r => r.status === "Sudah Diperiksa" || r.td);

  const tdNormal = examined.filter(r => r.kategori_td === 'Normal').length;
  const tdPra = examined.filter(r => r.kategori_td === 'Pra-Hipertensi').length;
  const tdTinggi = examined.filter(r => r.kategori_td === 'Tinggi').length;
  const tdRendah = examined.filter(r => r.kategori_td === 'Hipotensi').length;

  const gdsNormal = examined.filter(r => r.kategori_gds === 'Normal').length;
  const gdsTinggi = examined.filter(r => r.kategori_gds === 'Tinggi').length;

  const hbNormal = examined.filter(r => r.kategori_hb === 'Normal').length;
  const hbRingan = examined.filter(r => r.kategori_hb === 'Anemia Ringan').length;
  const hbBerat = examined.filter(r => r.kategori_hb === 'Anemia Berat').length;

  const imtKurus = examined.filter(r => r.kategori_imt === 'Kurus').length;
  const imtNormal = examined.filter(r => r.kategori_imt === 'Normal').length;
  const imtGemuk = examined.filter(r => r.kategori_imt === 'Gemuk' || r.kategori_imt === 'Obesitas').length;

  const gigiMasalah = examined.filter(r => !(r.gigi || '').includes('Sehat')).length;
  const gigiSehat = examined.filter(r => (r.gigi || '').includes('Sehat')).length;

  const telingaMasalah = examined.filter(r => !(r.telinga || '').includes('Normal')).length;
  const telingaSehat = examined.filter(r => (r.telinga || '').includes('Normal')).length;

  const mataNormal = examined.filter(r => r.mata === 'Tidak menggunakan kacamata').length;
  const mataKacamata = examined.filter(r => r.mata === 'Menggunakan kacamata').length;
  const mataGangguan = examined.filter(r => r.mata === 'Gangguan Penglihatan').length;

  createOrUpdateChart('dashDonutChart', {
    type: 'doughnut',
    data: {
      labels: ['TD Tinggi/Pra', 'GDS Tinggi', 'Anemia', 'Normal'],
      datasets: [{
        data: [tdTinggi + tdPra, gdsTinggi, hbRingan + hbBerat, Math.max(0, examined.length - (tdTinggi + tdPra + gdsTinggi + hbRingan + hbBerat))],
        backgroundColor: ['#F43F5E', '#F59E0B', '#A855F7', '#3B66F5'],
        borderWidth: 0
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, cutout: '70%', plugins: { legend: { display: false } } }
  });

  createOrUpdateChart('chart-imt', {
    type: 'doughnut',
    data: {
      labels: ['Kurus', 'Normal', 'Gemuk/Obesitas'],
      datasets: [{ data: [imtKurus, imtNormal, imtGemuk], backgroundColor: ['#F59E0B', '#10B981', '#F43F5E'] }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
  });

  createOrUpdateChart('chart-td', {
    type: 'pie',
    data: {
      labels: ['Normal', 'Pra-Hipertensi', 'Tinggi', 'Hipotensi'],
      datasets: [{ data: [tdNormal, tdPra, tdTinggi, tdRendah], backgroundColor: ['#10B981', '#F59E0B', '#F43F5E', '#3B66F5'] }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
  });

  createOrUpdateChart('chart-gds', {
    type: 'pie',
    data: {
      labels: ['Normal (70-199)', 'Tinggi (>=200)'],
      datasets: [{ data: [gdsNormal, gdsTinggi], backgroundColor: ['#10B981', '#F59E0B'] }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
  });

  createOrUpdateChart('chart-hb', {
    type: 'doughnut',
    data: {
      labels: ['Normal (>=12)', 'Anemia Ringan', 'Anemia Berat'],
      datasets: [{ data: [hbNormal, hbRingan, hbBerat], backgroundColor: ['#10B981', '#F59E0B', '#E11D48'] }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
  });

  createOrUpdateChart('chart-gigi-telinga', {
    type: 'bar',
    data: {
      labels: ['Gigi', 'Telinga'],
      datasets: [
        { label: 'Ada Keluhan/Serumen', data: [gigiMasalah, telingaMasalah], backgroundColor: '#F43F5E', borderRadius: 6 },
        { label: 'Sehat/Normal', data: [gigiSehat, telingaSehat], backgroundColor: '#3B66F5', borderRadius: 6 }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
  });

  createOrUpdateChart('chart-mata', {
    type: 'doughnut',
    data: {
      labels: ['Normal', 'Kacamata', 'Gangguan Visus'],
      datasets: [{ data: [mataNormal, mataKacamata, mataGangguan], backgroundColor: ['#14B8A6', '#6366F1', '#F43F5E'] }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
  });
}

// ==================== EXPORT EXCEL (.XLSX) & CSV ====================
function exportToExcel() {
  if (typeof XLSX === 'undefined') {
    exportToCSV();
    return;
  }
  const exportRows = records.map((r, i) => ({
    "No": i + 1,
    "Status": r.status || "Belum Diperiksa",
    "NIK": r.nik || "-",
    "Nama Lengkap": r.nama,
    "Tanggal Lahir": r.tanggal_lahir || "-",
    "Jenis Kelamin": r.gender || "-",
    "Alamat": r.alamat || "-",
    "TB (cm)": r.tb || "",
    "BB (kg)": r.bb || "",
    "IMT": r.imt || "",
    "Kategori IMT": r.kategori_imt || "-",
    "Tekanan Darah (TD)": r.td || "",
    "Kategori TD": r.kategori_td || "-",
    "GDS (mg/dL)": r.gds || "",
    "Kategori GDS": r.kategori_gds || "-",
    "HB (g/dL)": r.hb || "",
    "Kategori HB": r.kategori_hb || "-",
    "Hasil Mata": r.mata || "-",
    "Keterangan Mata": r.ket_mata || "",
    "Hasil Telinga": r.telinga || "-",
    "Keterangan Telinga": r.ket_telinga || "",
    "Hasil Gigi": r.gigi || "-",
    "Keterangan Gigi": r.ket_gigi || ""
  }));

  const ws = XLSX.utils.json_to_sheet(exportRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Data_Pasien");
  const safeLocation = (appSettings.locationName || "Puskesmas").replace(/[^a-zA-Z0-9]/g, "_");
  XLSX.writeFile(wb, `Laporan_Kesehatan_Kita_${safeLocation}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  showToast("File Excel (.xlsx) berhasil diunduh!", "success");
}

function exportToCSV() {
  const headers = [
    "Status", "NIK", "Nama Lengkap", "Tanggal Lahir", "Jenis Kelamin", "Alamat",
    "TB (cm)", "BB (kg)", "IMT", "Kategori IMT", "Tekanan Darah", "Kategori TD",
    "GDS", "Kategori GDS", "HB", "Kategori HB", "Mata", "Telinga", "Gigi"
  ];
  const rows = records.map(r => [
    `"${r.status || 'Belum Diperiksa'}"`, `"${r.nik || ''}"`, `"${r.nama}"`,
    r.tanggal_lahir || '', `"${r.gender || ''}"`, `"${r.alamat || ''}"`,
    r.tb || '', r.bb || '', r.imt || '', r.kategori_imt || '-',
    r.td || '', r.kategori_td || '-', r.gds || '', r.kategori_gds || '-',
    r.hb || '', r.kategori_hb || '-', `"${r.mata || ''}"`, `"${r.telinga || ''}"`, `"${r.gigi || ''}"`
  ]);

  const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
  const link = document.createElement("a");
  link.setAttribute("href", encodeURI(csvContent));
  const safeLocation = (appSettings.locationName || "Puskesmas").replace(/[^a-zA-Z0-9]/g, "_");
  link.setAttribute("download", `Laporan_Kesehatan_Kita_${safeLocation}_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast("Laporan CSV berhasil diunduh!", "success");
}

// ==================== PROFIL LOKASI, SHEETS & BACKUP JSON ====================
function applyWorkplaceProfileUI() {
  const loc = appSettings.locationName || defaultSettings.locationName;
  const unit = appSettings.unitName || defaultSettings.unitName;
  const staff = appSettings.staffName || defaultSettings.staffName;

  document.getElementById('banner-location-name').textContent = loc;
  document.getElementById('banner-staff-name').textContent = staff;
  document.getElementById('profile-location-name').textContent = loc;
  document.getElementById('profile-unit-name').textContent = unit;
  document.getElementById('profile-staff-name').textContent = staff;
  document.getElementById('table-location-title').textContent = loc;
  document.title = `Kesehatan Kita - ${loc}`;
}

function openProfileModal() {
  document.getElementById('edit-location-input').value = appSettings.locationName;
  document.getElementById('edit-unit-input').value = appSettings.unitName;
  document.getElementById('edit-staff-input').value = appSettings.staffName;
  document.getElementById('profile-modal').classList.remove('hidden');
}

function closeProfileModal() {
  document.getElementById('profile-modal').classList.add('hidden');
}

function saveProfileSettings(e) {
  e.preventDefault();
  appSettings.locationName = document.getElementById('edit-location-input').value.trim() || defaultSettings.locationName;
  appSettings.unitName = document.getElementById('edit-unit-input').value.trim() || defaultSettings.unitName;
  appSettings.staffName = document.getElementById('edit-staff-input').value.trim() || defaultSettings.staffName;
  persistAllState("Pengaturan Tersimpan");
  applyWorkplaceProfileUI();
  closeProfileModal();
  showToast("Profil petugas & lokasi diperbarui!", "success");
}

function openSheetModal() {
  document.getElementById('apps-script-url').value = appSettings.sheetUrl || "";
  document.getElementById('sheet-modal').classList.remove('hidden');
}

function closeSheetModal() {
  document.getElementById('sheet-modal').classList.add('hidden');
}

function saveSheetUrl() {
  appSettings.sheetUrl = document.getElementById('apps-script-url').value.trim();
  persistAllState("Koneksi Sheets Disimpan");
  updateSheetStatusUI();
  closeSheetModal();
  if (appSettings.sheetUrl) {
    showToast("Google Spreadsheet dihubungkan!", "success");
    syncFromGoogleSheets();
  } else {
    showToast("Koneksi Spreadsheet dilepas (Mode Lokal).", "info");
  }
}

function updateSheetStatusUI() {
  const dot = document.getElementById('status-dot');
  const text = document.getElementById('status-text');
  if (appSettings.sheetUrl) {
    dot.className = "w-2.5 h-2.5 rounded-full bg-emerald-500";
    text.textContent = "Google Sheets";
    text.className = "text-emerald-700 font-semibold";
  } else {
    dot.className = "w-2.5 h-2.5 rounded-full bg-amber-400";
    text.textContent = "Mode Lokal";
    text.className = "text-slate-600";
  }
}

async function syncFromGoogleSheets() {
  if (!appSettings.sheetUrl) {
    openSheetModal();
    return;
  }
  showToast("Menyinkronkan data dari Google Sheets...", "info");
  try {
    const res = await fetch(appSettings.sheetUrl);
    const json = await res.json();
    if (json.status === "success" && Array.isArray(json.data) && json.data.length > 0) {
      const mapped = json.data.reverse().map((row, idx) => mapSpreadsheetRowToPatient({ ...row, id: idx + 1000 }));
      records = mapped;
      persistAllState("Sinkronisasi Sheets");
      refreshAllViews();
      showToast(`Berhasil memuat ${records.length} data dari Google Sheets!`, "success");
    } else {
      showToast("Spreadsheet terhubung, belum ada data baru.", "info");
    }
  } catch (err) {
    showToast("Gagal mengambil data dari Google Sheets.", "warning");
  }
}

function openBackupModal() {
  document.getElementById('backup-modal').classList.remove('hidden');
}

function closeBackupModal() {
  document.getElementById('backup-modal').classList.add('hidden');
}

function downloadJSONBackup() {
  const payload = { app: "Kesehatan Kita", exportedAt: new Date().toISOString(), settings: appSettings, records };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Backup_Kesehatan_Kita_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("File cadangan JSON berhasil diunduh!", "success");
}

function restoreJSONBackup(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const parsed = JSON.parse(e.target.result);
      if (Array.isArray(parsed.records)) {
        records = parsed.records;
        if (parsed.settings) appSettings = { ...appSettings, ...parsed.settings };
        persistAllState("Dipulihkan dari Backup");
        applyWorkplaceProfileUI();
        updateSheetStatusUI();
        refreshAllViews();
        closeBackupModal();
        showToast(`Berhasil memulihkan ${records.length} data pasien!`, "success");
      } else {
        showToast("Format file cadangan tidak valid.", "warning");
      }
    } catch (err) {
      showToast("Gagal membaca file backup JSON.", "warning");
    }
  };
  reader.readAsText(file);
}

// ==================== TOAST NOTIFICATION ====================
function showToast(message, type = "info") {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  const colors = {
    success: "bg-emerald-600 text-white",
    warning: "bg-amber-500 text-white",
    info: "bg-brand-600 text-white"
  };
  toast.className = `${colors[type] || colors.info} px-4 py-3 rounded-2xl shadow-lg text-xs font-semibold flex items-center justify-between gap-3 pointer-events-auto transition-all`;
  toast.innerHTML = `<span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}
