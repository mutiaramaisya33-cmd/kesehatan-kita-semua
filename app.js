/* Kesehatan Kita — Main Application Controller */

const STORAGE_KEY = "kesehatanKita_patients_v3";
const DRAFT_KEY = "kesehatanKita_draftForm_v3";
const SETTINGS_KEY = "kesehatanKita_settings_v3";
const IDB_NAME = "KesehatanKitaDB_v3";
const IDB_STORE = "stateStore";

const defaultSettings = {
  locationName: "Puskesmas Wedomartani",
  unitName: "Poli Umum & Posbindu",
  staffName: "Tim Kesehatan",
  workingHours: "08:00 - 14:00",
  sheetUrl: ""
};

const rawDefaultRecords = [
  {
    id: 101,
    nik: "3404011405780001",
    nama: "Budi Santoso",
    tanggal_lahir: "1978-05-14",
    jk: "Laki-laki",
    alamat: "Jl. Kaliurang Km 10, Sleman",
    tb: 168,
    bb: 76,
    sistol: 146,
    diastol: 94,
    gds: 215,
    hb: 13.5,
    mata: "Menggunakan Kacamata",
    telinga: "Bersih / Normal",
    gigi: "Karies / Gigi Berlubang",
    catatan_petugas: "Edukasi diet rendah garam & gula, kontrol ulang 2 minggu.",
    tanggal_periksa: new Date().toISOString().slice(0, 10)
  },
  {
    id: 102,
    nik: "3404026108920002",
    nama: "Siti Rahmawati",
    tanggal_lahir: "1992-08-21",
    jk: "Perempuan",
    alamat: "Dusun Pokoh, Wedomartani",
    tb: 158,
    bb: 53,
    sistol: 112,
    diastol: 74,
    gds: 104,
    hb: 10.8,
    mata: "Normal (Tidak Berkacamata)",
    telinga: "Serumen (Kotoran Telinga)",
    gigi: "Sehat / Tidak Bermasalah",
    catatan_petugas: "Diberikan Tablet Tambah Darah (TTD) & edukasi pembersihan telinga.",
    tanggal_periksa: new Date().toISOString().slice(0, 10)
  },
  {
    id: 103,
    nik: "3404030211850004",
    nama: "Ahmad Fauzi",
    tanggal_lahir: "1985-11-02",
    jk: "Laki-laki",
    alamat: "Perum Griya Taman Asri",
    tanggal_periksa: new Date().toISOString().slice(0, 10)
  }
];

let records = [];
let appSettings = { ...defaultSettings };
let batchPreviewList = [];
let chartInstances = {};
let pendingDeleteIds = [];
let matchedExistingIdByNIK = null;
let currentPhotoOCRType = "single";
let selectedCalendarDate = new Date().toISOString().slice(0, 10);

// State untuk Foto Upload & Scan Kamera
let currentPhotoDataUrl = "";
let currentPhotoRotation = 0;
let liveCameraStream = null;
let liveCameraTarget = "upload"; // 'upload' | 'form'

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// ==================== INDEXEDDB + LOCALSTORAGE ====================
function openIDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error("IndexedDB tidak tersedia"));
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
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(val, key);
  } catch (e) {}
}

async function loadFromIDB(key) {
  try {
    const db = await openIDB();
    return new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  } catch (e) {
    return null;
  }
}

function persistAllState(label = "Tersimpan Otomatis") {
  const nowStr = new Date().toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(appSettings));
  } catch (e) {}

  saveToIDB(STORAGE_KEY, records);
  saveToIDB(SETTINGS_KEY, appSettings);

  const autoText = document.getElementById("autosave-text");
  const lastSavedEl = document.getElementById("backup-last-saved");
  if (autoText) autoText.textContent = `${label} • ${nowStr}`;
  if (lastSavedEl) lastSavedEl.textContent = `Terakhir tersimpan otomatis: ${nowStr}`;
}

// ==================== INITIALIZATION ====================
window.onload = async function () {
  updateDateDisplay();
  setupDragAndDropExcel();
  setupDragAndDropPhoto();
  initExamDefaultDescriptions();

  const lsSettings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
  const idbSettings = await loadFromIDB(SETTINGS_KEY);
  appSettings = { ...defaultSettings, ...(lsSettings || idbSettings || {}) };

  const lsRecords = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
  const idbRecords = await loadFromIDB(STORAGE_KEY);

  if (Array.isArray(lsRecords)) {
    records = lsRecords.map(enrichPatientRecord);
  } else if (Array.isArray(idbRecords)) {
    records = idbRecords.map(enrichPatientRecord);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } else {
    records = rawDefaultRecords.map(enrichPatientRecord);
    persistAllState("Data Awal Siap");
  }

  applyWorkplaceProfileUI();
  updateSheetStatusUI();
  renderCalendarPanel();
  refreshAllViews();
  await restoreDraftFormIfAny();
};

window.addEventListener("beforeunload", function () {
  saveDraftForm();
});

function updateDateDisplay() {
  const options = { weekday: "long", year: "numeric", month: "long", day: "numeric" };
  const dateEl = document.getElementById("current-date-display");
  if (dateEl) {
    dateEl.textContent = new Date().toLocaleDateString("id-ID", options);
  }
}

function setupDragAndDropExcel() {
  const dz = document.getElementById("excel-dropzone");
  if (!dz) return;
  ["dragenter", "dragover"].forEach(evt => {
    dz.addEventListener(evt, (e) => {
      e.preventDefault();
      dz.classList.add("dropzone-active");
    });
  });
  ["dragleave", "drop"].forEach(evt => {
    dz.addEventListener(evt, (e) => {
      e.preventDefault();
      dz.classList.remove("dropzone-active");
    });
  });
  dz.addEventListener("drop", (e) => {
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      handleExcelFileObject(files[0]);
    }
  });
}

function setupDragAndDropPhoto() {
  const dz = document.getElementById("photo-dropzone");
  if (!dz) return;
  ["dragenter", "dragover"].forEach(evt => {
    dz.addEventListener(evt, (e) => {
      e.preventDefault();
      dz.classList.add("dropzone-active");
    });
  });
  ["dragleave", "drop"].forEach(evt => {
    dz.addEventListener(evt, (e) => {
      e.preventDefault();
      dz.classList.remove("dropzone-active");
    });
  });
  dz.addEventListener("drop", (e) => {
    const files = e.dataTransfer?.files;
    if (files && files.length > 0 && files[0].type.startsWith("image/")) {
      loadAndScanPhotoFile(files[0], "galeri", "upload");
    }
  });
}

// ==================== NAVIGATION ====================
function switchTab(tabName) {
  const views = ["dashboard", "upload", "input", "tabel", "laporan"];
  views.forEach(v => {
    const viewEl = document.getElementById(`view-${v}`);
    if (viewEl) viewEl.classList.add("hidden");
    const navBtn = document.getElementById(`nav-${v}`);
    if (navBtn) navBtn.classList.remove("active");
  });

  document.querySelectorAll("[data-mobile-tab]").forEach(btn => {
    btn.classList.toggle("active", btn.getAttribute("data-mobile-tab") === tabName);
  });

  const targetView = document.getElementById(`view-${tabName}`);
  if (targetView) targetView.classList.remove("hidden");

  const activeNav = document.getElementById(`nav-${tabName}`);
  if (activeNav) activeNav.classList.add("active");

  if (tabName === "dashboard" || tabName === "laporan") {
    renderAllCharts();
  }
}

function openPendingFilter() {
  document.getElementById("filter-kategori").value = "BELUM_PERIKSA";
  renderFullTable();
  switchTab("tabel");
  showToast("Menampilkan daftar antrean pasien yang belum diperiksa.", "info");
}

// ==================== PROFILE / WORKPLACE ====================
function applyWorkplaceProfileUI() {
  const loc = appSettings.locationName || defaultSettings.locationName;
  const unit = appSettings.unitName || defaultSettings.unitName;
  const staff = appSettings.staffName || defaultSettings.staffName;
  const hours = appSettings.workingHours || defaultSettings.workingHours;

  document.getElementById("banner-location-name").textContent = loc;
  document.getElementById("banner-staff-name").textContent = staff;
  document.getElementById("profile-location-name").textContent = loc;
  document.getElementById("profile-unit-name").textContent = unit;
  document.getElementById("profile-staff-name").textContent = staff;
  document.getElementById("profile-hours").textContent = hours;
  document.getElementById("table-location-title").textContent = loc;
  const mobileLoc = document.getElementById("mobile-location-label");
  if (mobileLoc) mobileLoc.textContent = loc;
  document.title = `Kesehatan Kita — ${loc}`;
}

function openProfileModal() {
  document.getElementById("edit-location-input").value = appSettings.locationName;
  document.getElementById("edit-unit-input").value = appSettings.unitName;
  document.getElementById("edit-staff-input").value = appSettings.staffName;
  document.getElementById("edit-hours-input").value = appSettings.workingHours || "08:00 - 14:00";
  document.getElementById("profile-modal").classList.remove("hidden");
}

function closeProfileModal() {
  document.getElementById("profile-modal").classList.add("hidden");
}

function saveProfileSettings(e) {
  e.preventDefault();
  appSettings.locationName = document.getElementById("edit-location-input").value.trim() || defaultSettings.locationName;
  appSettings.unitName = document.getElementById("edit-unit-input").value.trim() || defaultSettings.unitName;
  appSettings.staffName = document.getElementById("edit-staff-input").value.trim() || defaultSettings.staffName;
  appSettings.workingHours = document.getElementById("edit-hours-input").value.trim() || defaultSettings.workingHours;
  persistAllState("Pengaturan Tersimpan");
  applyWorkplaceProfileUI();
  closeProfileModal();
  showToast(`Profil diperbarui (${appSettings.locationName}).`, "success");
}

// ==================== RIGHT PANEL CALENDAR & QUEUE ====================
function renderCalendarPanel() {
  const strip = document.getElementById("calendar-week-strip");
  const monthPill = document.getElementById("calendar-month-pill");
  if (!strip) return;

  const today = new Date();
  const monthName = today.toLocaleDateString("id-ID", { month: "long" });
  monthPill.textContent = monthName.charAt(0).toUpperCase() + monthName.slice(1);

  const dayOfWeek = today.getDay();
  const startOfWeek = new Date(today);
  startOfWeek.setDate(today.getDate() - dayOfWeek);

  const dayNames = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
  let html = "";

  for (let i = 0; i < 7; i++) {
    const d = new Date(startOfWeek);
    d.setDate(startOfWeek.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    const isActive = iso === selectedCalendarDate;

    html += `
      <button type="button" onclick="selectCalendarDate('${iso}')"
        class="cal-day-pill ${isActive ? "active" : "text-slate-600 hover:bg-surface"} py-2 px-1 rounded-2xl flex flex-col items-center gap-1">
        <span class="text-[10px] font-medium ${isActive ? "text-blue-100" : "text-slate-400"}">${dayNames[i]}</span>
        <span class="text-xs font-extrabold">${d.getDate()}</span>
      </button>
    `;
  }
  strip.innerHTML = html;
  renderCalendarQueueList();
}

function selectCalendarDate(isoDate) {
  selectedCalendarDate = isoDate;
  renderCalendarPanel();
}

function renderCalendarQueueList() {
  const listEl = document.getElementById("calendar-queue-list");
  if (!listEl) return;

  const matching = records.filter(r => r.tanggal_periksa === selectedCalendarDate);
  const displayList = matching.length > 0 ? matching.slice(0, 6) : records.slice(0, 5);

  if (displayList.length === 0) {
    listEl.innerHTML = `<p class="text-xs text-slate-400 py-3 text-center">Belum ada jadwal atau antrean pasien.</p>`;
    return;
  }

  listEl.innerHTML = displayList.map((r, idx) => {
    const isDone = r.status === "Sudah Diperiksa";
    const dotClass = !isDone ? "bg-amber-400" : (r.has_risk ? "bg-rose-500" : "bg-emerald-500");
    const statusText = !isDone ? "Menunggu Periksa" : (r.has_risk ? "Perlu Tindak Lanjut" : "Normal / Selesai");
    const timeSlot = `${String(8 + idx).padStart(2, "0")}:00`;

    return `
      <div onclick="startExaminePatient(${r.id})" class="cursor-pointer group flex items-start gap-3 p-2 rounded-xl hover:bg-surface transition-all">
        <span class="text-[11px] font-semibold text-slate-400 w-10 shrink-0 pt-0.5">${timeSlot}</span>
        <span class="w-2 h-2 rounded-full ${dotClass} mt-1.5 shrink-0"></span>
        <div class="min-w-0 flex-1">
          <div class="text-xs font-bold text-slate-800 group-hover:text-brand-600 truncate">${escapeHtml(r.nama)}</div>
          <div class="text-[11px] text-slate-400 truncate">${statusText}${r.td ? ` • TD ${escapeHtml(r.td)}` : ""}</div>
        </div>
      </div>
    `;
  }).join("");
}

// ==================== UPLOAD CENTER (EXCEL, FOTO GALERI/SCAN, AUTO NIK) ====================
function switchUploadMode(mode) {
  ["excel", "photo", "nik"].forEach(m => {
    document.getElementById(`upload-panel-${m}`).classList.toggle("hidden", m !== mode);
    const btn = document.getElementById(`upload-tab-${m}`);
    if (m === mode) {
      btn.classList.add("tab-pill-active");
      btn.classList.remove("text-slate-600", "hover:bg-white");
    } else {
      btn.classList.remove("tab-pill-active");
      btn.classList.add("text-slate-600", "hover:bg-white");
    }
  });
}

function handleExcelUpload(event) {
  const file = event.target.files[0];
  if (file) handleExcelFileObject(file);
  event.target.value = "";
}

async function handleExcelFileObject(file) {
  try {
    const res = await parseSpreadsheetFile(file);
    const infoBox = document.getElementById("excel-detected-info");
    const infoText = document.getElementById("excel-detected-text");

    if (!res.rows || res.rows.length === 0) {
      showToast("File Excel/CSV terbaca, tetapi tidak ada baris pasien yang valid.", "warning");
      return;
    }

    batchPreviewList = res.rows;
    renderBatchPreview();

    infoBox.classList.remove("hidden");
    const colsLabel = res.detectedColumns.length > 0
      ? res.detectedColumns.map(c => c.toUpperCase()).join(", ")
      : "Deteksi Otomatis Baris";
    infoText.textContent = `File "${file.name}" (${res.rows.length} pasien) • Kolom terdeteksi: ${colsLabel}`;
    showToast(`Berhasil membaca ${res.rows.length} data pasien dari "${file.name}"!`, "success");
  } catch (err) {
    showToast(`Gagal membaca file: ${err.message}`, "warning");
  }
}

// ==================== FOTO UPLOAD (GALERI + SCAN KAMERA + KAMERA LIVE) ====================
function setPhotoOCRType(type) {
  currentPhotoOCRType = type;
  const btnSingle = document.getElementById("ocr-mode-single");
  const btnBatch = document.getElementById("ocr-mode-batch");
  if (type === "single") {
    btnSingle.className = "flex-1 py-2 px-3 rounded-xl text-xs font-bold bg-brand-600 text-white";
    btnBatch.className = "flex-1 py-2 px-3 rounded-xl text-xs font-bold bg-surface text-slate-600 border border-slate-200";
  } else {
    btnBatch.className = "flex-1 py-2 px-3 rounded-xl text-xs font-bold bg-brand-600 text-white";
    btnSingle.className = "flex-1 py-2 px-3 rounded-xl text-xs font-bold bg-surface text-slate-600 border border-slate-200";
  }
}

function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => reject(new Error("Gagal membaca file foto."));
    reader.readAsDataURL(file);
  });
}

async function runOCRWithFallback(dataUrl, rotationDeg, highContrast, onProgress) {
  const firstProcessed = await preprocessImageForOCR(dataUrl, { rotationDeg, highContrast });
  const res1 = await Tesseract.recognize(firstProcessed, "ind", {
    logger: (m) => {
      if (m.status === "recognizing text" && onProgress) {
        onProgress(`Membaca foto: ${Math.round(m.progress * 100)}%`);
      }
    }
  });

  let text = (res1.data && res1.data.text) ? res1.data.text.trim() : "";
  let parsed = parseFreeTextToPatient(text);

  // Jika mode normal gagal membaca Nama pada foto tunggal, coba otomatis 1x lagi dengan Mode Kontras Tinggi
  if (currentPhotoOCRType === "single" && !parsed.nama && !highContrast) {
    if (onProgress) onProgress("Mempertajam kontras untuk membaca Nama pada foto...");
    const secondProcessed = await preprocessImageForOCR(dataUrl, { rotationDeg, highContrast: true });
    const res2 = await Tesseract.recognize(secondProcessed, "ind", {
      logger: (m) => {
        if (m.status === "recognizing text" && onProgress) {
          onProgress(`Scan ulang kontras tinggi: ${Math.round(m.progress * 100)}%`);
        }
      }
    });
    const text2 = (res2.data && res2.data.text) ? res2.data.text.trim() : "";
    const parsed2 = parseFreeTextToPatient(text2);
    if (parsed2.nama || text2.length > text.length) {
      text = text2;
      parsed = parsed2;
    }
  }

  return { text, parsed };
}

function handlePhotoOCRUpload(event, sourceLabel = "galeri") {
  const file = event.target.files[0];
  if (!file) return;
  loadAndScanPhotoFile(file, sourceLabel, "upload");
  event.target.value = "";
}

async function loadAndScanPhotoFile(fileOrDataUrl, sourceLabel = "galeri", targetContext = "upload") {
  try {
    const dataUrl = typeof fileOrDataUrl === "string"
      ? fileOrDataUrl
      : await fileToDataURL(fileOrDataUrl);

    if (targetContext === "upload") {
      currentPhotoDataUrl = dataUrl;
      currentPhotoRotation = 0;

      const img = document.getElementById("ocr-photo-preview");
      img.src = dataUrl;
      img.classList.remove("hidden");
      document.getElementById("ocr-upload-placeholder").classList.add("hidden");
      document.getElementById("ocr-image-controls").classList.remove("hidden");

      await executeUploadCenterOCR(sourceLabel);
    } else {
      await executeFormQuickOCR(dataUrl, sourceLabel);
    }
  } catch (err) {
    showToast("Gagal membuka foto.", "warning");
  }
}

async function executeUploadCenterOCR(sourceLabel = "foto") {
  if (!currentPhotoDataUrl) return;
  const highContrast = document.getElementById("ocr-high-contrast").checked;
  const progressBox = document.getElementById("ocr-progress-box");
  const progressText = document.getElementById("ocr-progress-text");

  progressBox.classList.remove("hidden");
  progressText.textContent = `Memproses foto dari ${sourceLabel}...`;

  try {
    const { text, parsed } = await runOCRWithFallback(
      currentPhotoDataUrl,
      currentPhotoRotation,
      highContrast,
      (msg) => { progressText.textContent = msg; }
    );

    progressBox.classList.add("hidden");
    document.getElementById("ocr-raw-textarea").value = text;
    syncExtractedSummaryFromTextarea();

    if (!text) {
      showToast("Foto tidak menghasilkan teks. Coba putar foto atau aktifkan Kontras Tinggi lalu Scan Ulang.", "warning");
      return;
    }

    if (currentPhotoOCRType === "single") {
      if (parsed.nama) {
        showToast(`Scan berhasil! Nama terbaca: "${parsed.nama}"`, "success");
      } else {
        showToast("Teks terbaca, namun Nama belum terdeteksi jelas. Cek/isi di kolom Nama Pasien Terbaca.", "warning");
        document.getElementById("ocr-detected-name").focus();
      }
    } else {
      parseTextareaToBatchPreview();
    }
  } catch (err) {
    progressBox.classList.add("hidden");
    showToast("Gagal menjalankan OCR pada gambar.", "warning");
  }
}

function rotateAndRescanPhoto() {
  if (!currentPhotoDataUrl) return;
  currentPhotoRotation = (currentPhotoRotation + 90) % 360;
  // Tampilkan hasil rotasi di preview
  preprocessImageForOCR(currentPhotoDataUrl, {
    rotationDeg: currentPhotoRotation,
    highContrast: document.getElementById("ocr-high-contrast").checked
  }).then(rotatedUrl => {
    document.getElementById("ocr-photo-preview").src = rotatedUrl;
  });
  executeUploadCenterOCR("rotasi");
}

function rescanCurrentPhoto() {
  if (!currentPhotoDataUrl) return;
  executeUploadCenterOCR("scan ulang");
}

function syncExtractedSummaryFromTextarea() {
  const raw = document.getElementById("ocr-raw-textarea").value;
  const parsed = parseFreeTextToPatient(raw);
  const nameInput = document.getElementById("ocr-detected-name");
  const badge = document.getElementById("ocr-name-badge");
  const hint = document.getElementById("ocr-name-hint");
  const chipsEl = document.getElementById("ocr-detected-chips");

  if (!raw.trim()) {
    nameInput.value = "";
    badge.textContent = "Menunggu Foto";
    badge.className = "px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-slate-200 text-slate-600";
    hint.textContent = "Pastikan Nama terbaca sebelum mengirim data ke Form Input.";
    hint.className = "text-[11px] text-slate-400 mt-1";
    chipsEl.innerHTML = "";
    return;
  }

  if (parsed.nama) {
    nameInput.value = parsed.nama;
    badge.textContent = "Nama Terbaca";
    badge.className = "px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-100 text-emerald-700";
    hint.textContent = `Nama "${parsed.nama}" siap diisi otomatis ke Form Input Pasien.`;
    hint.className = "text-[11px] text-emerald-700 font-semibold mt-1";
  } else {
    badge.textContent = "Nama Belum Terbaca";
    badge.className = "px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-amber-100 text-amber-800";
    hint.textContent = "Nama pada foto belum terdeteksi — putar foto / centang Kontras Tinggi lalu Scan Ulang, atau ketik Nama di atas.";
    hint.className = "text-[11px] text-amber-700 font-semibold mt-1";
  }

  const chips = [];
  if (parsed.nik) chips.push(`NIK: ${parsed.nik}`);
  if (parsed.tanggal_lahir) chips.push(`Lahir: ${parsed.tanggal_lahir}`);
  if (parsed.jk) chips.push(`JK: ${parsed.jk}`);
  if (parsed.alamat) chips.push(`Alamat: ${parsed.alamat}`);
  if (parsed.td) chips.push(`TD: ${parsed.td}`);
  if (parsed.hb) chips.push(`HB: ${parsed.hb}`);
  if (parsed.gds) chips.push(`GDS: ${parsed.gds}`);
  if (parsed.tb) chips.push(`TB: ${parsed.tb}`);
  if (parsed.bb) chips.push(`BB: ${parsed.bb}`);

  chipsEl.innerHTML = chips.map(c =>
    `<span class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-semibold text-slate-700">${escapeHtml(c)}</span>`
  ).join("");
}

function simulateSingleNoteOCR() {
  const sample = `NIK: 3404015707900001
Nama: Rina Kusuma Wardani
Alamat: Jl. Magelang Km 8, Sendangadi, Mlati, Sleman
TB: 160 cm
BB: 56 kg
TD: 118/78 mmHg
HB: 12.6 g/dL
GDS: 108 mg/dL
Mata: Normal tidak berkacamata
Telinga: Bersih
Gigi: Sehat`;
  document.getElementById("ocr-raw-textarea").value = sample;
  syncExtractedSummaryFromTextarea();
  showToast("Contoh teks foto KTP + catatan dimuat dan Nama terbaca otomatis!", "info");
}

function simulateBatchPhotoOCR() {
  setPhotoOCRType("batch");
  const sample = `1. 3404011203820001 | Hendra Wijaya | Dusun Krapyak, Wedomartani | 132/84
2. 3404026509950002 | Nurul Hidayah | Jl. Candi Gebang No. 8 | 110/70
3. 3404010412690003 | Slamet Riyadi | Perum Puri Domas Blok B2 | 152/96
4. 3404045806010005 | Ayu Kartika Sari | Dusun Jetis, Wedomartani`;
  document.getElementById("ocr-raw-textarea").value = sample;
  syncExtractedSummaryFromTextarea();
  parseTextareaToBatchPreview();
}

function parseTextareaToForm() {
  const raw = document.getElementById("ocr-raw-textarea").value.trim();
  const detectedNameField = document.getElementById("ocr-detected-name").value.trim();

  if (!raw && !detectedNameField) {
    showToast("Pilih foto dari Galeri atau Scan Kamera terlebih dahulu.", "warning");
    return;
  }

  const parsed = parseFreeTextToPatient(raw);
  if (detectedNameField) {
    parsed.nama = detectedNameField;
  }

  if (!parsed.nama || !parsed.nama.trim()) {
    showToast("Nama pasien wajib terbaca/terisi dari hasil scan foto sebelum masuk ke Form Input!", "warning");
    document.getElementById("ocr-detected-name").focus();
    return;
  }

  fillFormWithPatientObject(parsed, false);
  switchTab("input");
  showToast(`Data atas nama "${parsed.nama}" berhasil diisikan ke Form Input!`, "success");
}

function parseTextareaToBatchPreview() {
  const raw = document.getElementById("ocr-raw-textarea").value.trim();
  if (!raw) {
    showToast("Kotak teks masih kosong.", "warning");
    return;
  }
  const list = parseFreeTextToBatch(raw);
  if (list.length === 0) {
    showToast("Tidak ada baris nama pasien yang dapat dikenali.", "warning");
    return;
  }
  batchPreviewList = list;
  renderBatchPreview();
  showToast(`Berhasil membaca ${list.length} nama pasien dari foto/teks!`, "success");
}

// --- Kamera Live Modal (WebRTC) ---
async function openLiveCameraModal(target = "upload") {
  liveCameraTarget = target;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast("Browser tidak mendukung Kamera Live. Gunakan tombol 'Scan Kamera' atau 'Dari Galeri'.", "warning");
    return;
  }

  try {
    liveCameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    const video = document.getElementById("live-camera-video");
    video.srcObject = liveCameraStream;
    document.getElementById("live-camera-modal").classList.remove("hidden");
  } catch (err) {
    showToast("Izin kamera ditolak atau kamera tidak tersedia. Gunakan tombol 'Dari Galeri' atau 'Scan Kamera'.", "warning");
  }
}

function closeLiveCameraModal() {
  if (liveCameraStream) {
    liveCameraStream.getTracks().forEach(track => track.stop());
    liveCameraStream = null;
  }
  const video = document.getElementById("live-camera-video");
  if (video) video.srcObject = null;
  document.getElementById("live-camera-modal").classList.add("hidden");
}

function captureFromLiveCamera() {
  const video = document.getElementById("live-camera-video");
  if (!video || !video.videoWidth) {
    showToast("Kamera belum siap.", "warning");
    return;
  }
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/png");

  closeLiveCameraModal();
  loadAndScanPhotoFile(dataUrl, "kamera live", liveCameraTarget);
}

// --- Auto Upload NIK ---
function handleQuickNIKPreview() {
  const val = document.getElementById("quick-nik-input").value;
  const info = parseNIK(val);
  const box = document.getElementById("quick-nik-result");

  if (!info.nik) {
    box.innerHTML = `<span class="text-slate-400">Menunggu 16 digit NIK...</span>`;
    return;
  }
  if (!info.valid) {
    box.innerHTML = `<span class="text-amber-600 font-semibold">${escapeHtml(info.reason)}</span>`;
    return;
  }

  const existing = records.find(r => r.nik === info.nik);
  box.innerHTML = `
    <div class="text-emerald-700 font-bold mb-1">NIK Valid (16 Digit)</div>
    <div>Provinsi: <strong>${escapeHtml(info.province)}</strong></div>
    <div>Tanggal Lahir: <strong>${escapeHtml(info.tanggal_lahir)}</strong> (${info.umur} Tahun)</div>
    <div>Jenis Kelamin: <strong>${escapeHtml(info.jk)}</strong></div>
    ${existing ? `<div class="mt-1.5 p-2 rounded-lg bg-amber-50 text-amber-800 font-semibold">Sudah terdaftar atas nama: ${escapeHtml(existing.nama)}</div>` : ""}
  `;
}

function applyQuickNIKToForm() {
  const raw = document.getElementById("quick-nik-input").value;
  const info = parseNIK(raw);
  if (!info.valid) {
    showToast("Masukkan 16 digit NIK yang valid terlebih dahulu.", "warning");
    return;
  }
  const existing = records.find(r => r.nik === info.nik);
  if (existing) {
    startExaminePatient(existing.id);
  } else {
    clearDraftForm(false);
    document.getElementById("input-nik").value = info.nik;
    handleNIKInputChange();
    forceDecodeNIKToForm();
    switchTab("input");
    showToast("NIK otomatis mengisi Tanggal Lahir, Jenis Kelamin, dan Umur!", "success");
  }
}

function handleBatchNIKFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    document.getElementById("batch-nik-textarea").value = e.target.result;
    processBatchNIKText();
  };
  reader.readAsText(file);
  event.target.value = "";
}

function processBatchNIKText() {
  const raw = document.getElementById("batch-nik-textarea").value.trim();
  if (!raw) {
    showToast("Tempel daftar NIK terlebih dahulu.", "warning");
    return;
  }
  const list = parseFreeTextToBatch(raw);
  if (list.length === 0) {
    showToast("Tidak ditemukan NIK atau nama yang valid.", "warning");
    return;
  }
  batchPreviewList = list;
  renderBatchPreview();
  showToast(`Berhasil memproses ${list.length} entri NIK otomatis!`, "success");
}

// --- Batch Preview Table ---
function renderBatchPreview() {
  const section = document.getElementById("batch-preview-section");
  const tbody = document.getElementById("batch-preview-body");
  document.getElementById("batch-preview-count").textContent = batchPreviewList.length;

  if (batchPreviewList.length === 0) {
    section.classList.add("hidden");
    return;
  }

  section.classList.remove("hidden");
  tbody.innerHTML = batchPreviewList.map((item, idx) => {
    const nikValid = parseNIK(item.nik).valid;
    const medisSummary = [
      item.td ? `TD ${item.td}` : "",
      item.hb ? `HB ${item.hb}` : "",
      item.gds ? `GDS ${item.gds}` : "",
      (item.tb && item.bb) ? `${item.tb}cm/${item.bb}kg` : ""
    ].filter(Boolean).join(" • ") || "Belum ada data lab/fisik";

    return `
      <tr>
        <td class="py-2.5 px-2.5 text-center">
          <input type="checkbox" ${item.selected ? "checked" : ""} onchange="batchPreviewList[${idx}].selected = this.checked" class="rounded border-slate-300" />
        </td>
        <td class="py-2.5 px-2.5">
          <input type="text" value="${escapeHtml(item.nik || "")}" placeholder="16 digit NIK"
            onchange="updateBatchItemField(${idx}, 'nik', this.value)"
            class="w-full bg-surface px-2 py-1.5 rounded-lg border ${item.nik && !nikValid ? "border-amber-400" : "border-slate-200"} text-xs font-mono" />
        </td>
        <td class="py-2.5 px-2.5">
          <input type="text" value="${escapeHtml(item.nama || "")}"
            onchange="updateBatchItemField(${idx}, 'nama', this.value)"
            class="w-full bg-surface px-2 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold" />
        </td>
        <td class="py-2.5 px-2.5">
          <input type="date" value="${item.tanggal_lahir && item.tanggal_lahir !== "-" ? item.tanggal_lahir : ""}"
            onchange="updateBatchItemField(${idx}, 'tanggal_lahir', this.value)"
            class="w-full bg-surface px-2 py-1.5 rounded-lg border border-slate-200 text-xs" />
        </td>
        <td class="py-2.5 px-2.5">
          <select onchange="updateBatchItemField(${idx}, 'jk', this.value)" class="w-full bg-surface px-2 py-1.5 rounded-lg border border-slate-200 text-xs">
            <option value="-" ${item.jk === "-" ? "selected" : ""}>-</option>
            <option value="Laki-laki" ${item.jk === "Laki-laki" ? "selected" : ""}>Laki-laki</option>
            <option value="Perempuan" ${item.jk === "Perempuan" ? "selected" : ""}>Perempuan</option>
          </select>
        </td>
        <td class="py-2.5 px-2.5">
          <input type="text" value="${escapeHtml(item.alamat === "-" ? "" : (item.alamat || ""))}" placeholder="Alamat..."
            onchange="updateBatchItemField(${idx}, 'alamat', this.value)"
            class="w-full bg-surface px-2 py-1.5 rounded-lg border border-slate-200 text-xs" />
        </td>
        <td class="py-2.5 px-2.5 text-[11px] text-slate-600">${escapeHtml(medisSummary)}</td>
        <td class="py-2.5 px-2.5">${getStatusBadge(item.status)}</td>
        <td class="py-2.5 px-2.5 text-center">
          <button type="button" onclick="removeBatchRow(${idx})" class="text-rose-500 hover:text-rose-700 p-1"><i class="ph-bold ph-x"></i></button>
        </td>
      </tr>
    `;
  }).join("");
}

function updateBatchItemField(idx, field, value) {
  const updated = { ...batchPreviewList[idx], [field]: value };
  if (field === "nik") {
    const info = parseNIK(value);
    if (info.valid) {
      updated.tanggal_lahir = info.tanggal_lahir;
      updated.jk = info.jk;
    }
  }
  batchPreviewList[idx] = { selected: updated.selected, ...enrichPatientRecord(updated) };
  renderBatchPreview();
}

function addEmptyBatchRow() {
  batchPreviewList.push({ selected: true, ...enrichPatientRecord({ nama: "" }) });
  renderBatchPreview();
}

function removeBatchRow(idx) {
  batchPreviewList.splice(idx, 1);
  renderBatchPreview();
}

function clearBatchPreview() {
  batchPreviewList = [];
  renderBatchPreview();
  const infoBox = document.getElementById("excel-detected-info");
  if (infoBox) infoBox.classList.add("hidden");
}

async function saveBatchToDatabase() {
  const chosen = batchPreviewList.filter(item => item.selected && (item.nama.trim() !== "" || item.nik.trim() !== ""));
  if (chosen.length === 0) {
    showToast("Pilih minimal 1 pasien valid untuk disimpan.", "warning");
    return;
  }

  let added = 0;
  let updated = 0;

  chosen.forEach((item, idx) => {
    const cleanRec = enrichPatientRecord({ ...item, id: Date.now() + idx });
    if (cleanRec.nik) {
      const existingIdx = records.findIndex(r => r.nik === cleanRec.nik);
      if (existingIdx !== -1) {
        records[existingIdx] = enrichPatientRecord({ ...records[existingIdx], ...cleanRec, id: records[existingIdx].id });
        updated++;
        return;
      }
    }
    records.unshift(cleanRec);
    added++;
  });

  persistAllState("Import Tersimpan");
  clearBatchPreview();
  refreshAllViews();

  if (appSettings.sheetUrl) {
    for (const item of chosen) {
      try {
        await fetch(appSettings.sheetUrl, {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(item)
        });
      } catch (e) {}
    }
  }

  showToast(`Berhasil menyimpan ${added} pasien baru${updated ? ` & memperbarui ${updated} pasien berdasarkan NIK` : ""}!`, "success");
  switchTab("tabel");
}

// ==================== FORM INPUT (AUTO NIK, FOTO GALERI/SCAN & MANUAL) ====================
function setInputEntryMode(mode) {
  const autoBar = document.getElementById("form-auto-bar");
  const btnAuto = document.getElementById("entry-mode-auto");
  const btnManual = document.getElementById("entry-mode-manual");

  if (mode === "auto") {
    autoBar.classList.remove("hidden");
    btnAuto.className = "px-3 py-1 rounded-lg text-[11px] font-bold bg-brand-600 text-white";
    btnManual.className = "px-3 py-1 rounded-lg text-[11px] font-bold text-slate-600";
  } else {
    autoBar.classList.add("hidden");
    btnManual.className = "px-3 py-1 rounded-lg text-[11px] font-bold bg-brand-600 text-white";
    btnAuto.className = "px-3 py-1 rounded-lg text-[11px] font-bold text-slate-600";
  }
}

function handleFormPhotoOCR(event, sourceLabel = "galeri") {
  const file = event.target.files[0];
  if (!file) return;
  loadAndScanPhotoFile(file, sourceLabel, "form");
  event.target.value = "";
}

async function executeFormQuickOCR(dataUrl, sourceLabel = "foto") {
  const statusEl = document.getElementById("form-ocr-status");
  statusEl.innerHTML = `<span class="text-brand-600 font-semibold">Memindai foto dari ${escapeHtml(sourceLabel)}...</span>`;

  try {
    const { text, parsed } = await runOCRWithFallback(dataUrl, 0, false, (msg) => {
      statusEl.innerHTML = `<span class="text-brand-600 font-semibold">${escapeHtml(msg)}</span>`;
    });

    if (!text) {
      statusEl.innerHTML = `<span class="text-rose-600 font-semibold">Foto tidak menghasilkan teks yang jelas. Coba ulangi di menu Upload Foto untuk memutar/menajamkan gambar.</span>`;
      showToast("Foto belum terbaca jelas.", "warning");
      return;
    }

    fillFormWithPatientObject(parsed, false);

    if (parsed.nama) {
      statusEl.innerHTML = `<span class="text-emerald-700 font-bold">Berhasil dari ${escapeHtml(sourceLabel)}! Nama terbaca: "${escapeHtml(parsed.nama)}"</span>`;
      showToast(`Nama "${parsed.nama}" dan data foto otomatis terisi!`, "success");
    } else {
      statusEl.innerHTML = `<span class="text-amber-700 font-bold">Data terisi sebagian, namun Nama belum terbaca jelas — mohon ketik Nama pasien di bawah.</span>`;
      showToast("Nama pada foto belum terbaca jelas. Silakan ketik atau scan ulang lewat menu Upload Foto.", "warning");
      document.getElementById("input-nama").focus();
    }
  } catch (err) {
    statusEl.textContent = "Gagal memindai foto otomatis, silakan isi manual.";
    showToast("Gagal membaca teks dari foto.", "warning");
  }
}

function simulateFormKTP() {
  const sample = parseFreeTextToPatient(`
    NIK: 3404015707900001
    Nama: Rina Kusuma Wardani
    Alamat: Jl. Magelang Km 8, Sendangadi, Mlati, Sleman
    TB: 160 cm
    BB: 56 kg
    TD: 118/78
    HB: 12.8
    GDS: 108
  `);
  fillFormWithPatientObject(sample, false);
  document.getElementById("form-ocr-status").innerHTML = `<span class="text-emerald-700 font-bold">Simulasi scan berhasil! Nama terbaca: "${escapeHtml(sample.nama)}"</span>`;
  showToast("Simulasi scan KTP & Auto-NIK berhasil diterapkan!", "success");
}

function handleNIKInputChange() {
  const nikInput = document.getElementById("input-nik").value;
  const digits = nikInput.replace(/\D/g, "");
  const badge = document.getElementById("nik-status-badge");
  const infoText = document.getElementById("nik-decoded-info");
  const dupBox = document.getElementById("duplicate-nik-alert");

  if (!digits) {
    badge.textContent = "Opsional / 16 digit";
    badge.className = "text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-500";
    infoText.textContent = "Ketik 16 digit NIK untuk isi otomatis Tanggal Lahir & Jenis Kelamin.";
    dupBox.classList.add("hidden");
    matchedExistingIdByNIK = null;
    return;
  }

  const parsed = parseNIK(digits);
  if (!parsed.valid) {
    badge.textContent = `${digits.length}/16 digit`;
    badge.className = "text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-700";
    infoText.textContent = parsed.reason;
    dupBox.classList.add("hidden");
    matchedExistingIdByNIK = null;
    return;
  }

  badge.textContent = "NIK Valid (16/16)";
  badge.className = "text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700";
  infoText.textContent = `Terdeteksi: ${parsed.jk} • Lahir ${parsed.tanggal_lahir} (${parsed.umur} Thn) • Prov. ${parsed.province}`;

  if (!document.getElementById("input-tgl-lahir").value) {
    document.getElementById("input-tgl-lahir").value = parsed.tanggal_lahir;
    updateAgeField();
  }
  if (!document.getElementById("input-jk").value) {
    document.getElementById("input-jk").value = parsed.jk;
    calculateMedicalMetrics();
  }

  const currentEditingId = Number(document.getElementById("editing-patient-id").value);
  const existing = records.find(r => r.nik === parsed.nik && r.id !== currentEditingId);
  if (existing) {
    matchedExistingIdByNIK = existing.id;
    document.getElementById("duplicate-nik-text").textContent =
      `NIK ${parsed.nik} sudah terdaftar atas nama "${existing.nama}".`;
    dupBox.classList.remove("hidden");
  } else {
    matchedExistingIdByNIK = null;
    dupBox.classList.add("hidden");
  }
}

function forceDecodeNIKToForm() {
  const digits = document.getElementById("input-nik").value.replace(/\D/g, "");
  const parsed = parseNIK(digits);
  if (!parsed.valid) {
    showToast(parsed.reason || "NIK belum valid 16 digit.", "warning");
    return;
  }
  document.getElementById("input-nik").value = parsed.nik;
  document.getElementById("input-tgl-lahir").value = parsed.tanggal_lahir;
  document.getElementById("input-jk").value = parsed.jk;
  updateAgeField();
  calculateMedicalMetrics();
  saveDraftForm();
  showToast(`Data dari NIK diterapkan: ${parsed.jk}, Lahir ${parsed.tanggal_lahir}.`, "success");
}

function loadExistingByMatchedNIK() {
  if (matchedExistingIdByNIK) {
    startExaminePatient(matchedExistingIdByNIK);
    document.getElementById("duplicate-nik-alert").classList.add("hidden");
  }
}

function updateAgeField() {
  const val = document.getElementById("input-tgl-lahir").value;
  const age = calculateAge(val);
  document.getElementById("input-umur").value = age != null ? `${age} Tahun` : "-";
}

function applyBadgeTone(el, tone, text) {
  el.textContent = text;
  const styles = {
    success: "px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-100 text-emerald-700",
    warning: "px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-amber-100 text-amber-700",
    danger: "px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-rose-100 text-rose-700",
    info: "px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-blue-100 text-brand-700",
    neutral: "px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-slate-100 text-slate-500"
  };
  el.className = styles[tone] || styles.neutral;
}

function calculateMedicalMetrics() {
  const tb = document.getElementById("input-tb").value;
  const bb = document.getElementById("input-bb").value;
  const sistol = document.getElementById("input-sistol").value;
  const diastol = document.getElementById("input-diastol").value;
  const hb = document.getElementById("input-hb").value;
  const gds = document.getElementById("input-gds").value;
  const jk = document.getElementById("input-jk").value;

  const imtRes = classifyIMT(tb, bb);
  document.getElementById("display-imt").textContent = imtRes.imt != null ? imtRes.imt : "-";
  applyBadgeTone(document.getElementById("badge-imt"), imtRes.badgeTone, imtRes.imt != null ? imtRes.category : "Menunggu TB & BB");
  document.getElementById("ket-imt-live").textContent = imtRes.keterangan;

  const tdRes = classifyTD(sistol, diastol);
  applyBadgeTone(document.getElementById("badge-td"), tdRes.badgeTone, tdRes.category);
  document.getElementById("ket-td-live").textContent = tdRes.keterangan;

  const hbRes = classifyHB(hb, jk);
  applyBadgeTone(document.getElementById("badge-hb"), hbRes.badgeTone, hbRes.category);
  document.getElementById("ket-hb-live").textContent = hbRes.keterangan;

  const gdsRes = classifyGDS(gds);
  applyBadgeTone(document.getElementById("badge-gds"), gdsRes.badgeTone, gdsRes.category);
  document.getElementById("ket-gds-live").textContent = gdsRes.keterangan;

  updateLiveOverallSummary();
  return { imtRes, tdRes, hbRes, gdsRes };
}

function initExamDefaultDescriptions() {
  ["mata", "telinga", "gigi"].forEach(part => {
    const sel = document.getElementById(`input-${part}`);
    const ket = document.getElementById(`input-ket-${part}`);
    if (sel && ket && !ket.value) {
      ket.value = getDefaultExamKeterangan(part, sel.value);
    }
  });
}

function handleExamStatusChange(part) {
  const sel = document.getElementById(`input-${part}`);
  const ket = document.getElementById(`input-ket-${part}`);
  if (sel && ket) {
    ket.value = getDefaultExamKeterangan(part, sel.value);
  }
  updateLiveOverallSummary();
}

function updateLiveOverallSummary() {
  const previewRec = enrichPatientRecord({
    nama: document.getElementById("input-nama").value || "Pasien",
    jk: document.getElementById("input-jk").value,
    tb: document.getElementById("input-tb").value,
    bb: document.getElementById("input-bb").value,
    sistol: document.getElementById("input-sistol").value,
    diastol: document.getElementById("input-diastol").value,
    hb: document.getElementById("input-hb").value,
    gds: document.getElementById("input-gds").value,
    mata: document.getElementById("input-mata").value,
    telinga: document.getElementById("input-telinga").value,
    gigi: document.getElementById("input-gigi").value,
    status: "Sudah Diperiksa"
  });
  const el = document.getElementById("live-overall-summary");
  if (el) el.textContent = previewRec.ket_keseluruhan;
}

function fillFormWithPatientObject(p, isEditingExisting) {
  document.getElementById("editing-patient-id").value = isEditingExisting ? (p.id || "") : "";
  document.getElementById("input-nik").value = p.nik || "";
  document.getElementById("input-nama").value = p.nama || "";
  document.getElementById("input-jk").value = (p.jk && p.jk !== "-") ? p.jk : "";
  document.getElementById("input-tgl-lahir").value = (p.tanggal_lahir && p.tanggal_lahir !== "-") ? p.tanggal_lahir : "";
  document.getElementById("input-alamat").value = (p.alamat && p.alamat !== "-") ? p.alamat : "";

  document.getElementById("input-tb").value = p.tb || "";
  document.getElementById("input-bb").value = p.bb || "";

  let sis = p.sistol || "";
  let dia = p.diastol || "";
  if ((!sis || !dia) && p.td && String(p.td).includes("/")) {
    const parts = String(p.td).split("/");
    sis = parts[0];
    dia = parts[1];
  }
  document.getElementById("input-sistol").value = sis;
  document.getElementById("input-diastol").value = dia;

  document.getElementById("input-hb").value = p.hb || "";
  document.getElementById("input-gds").value = p.gds || "";

  const mataVal = normalizeExamChoice("mata", p.mata);
  const telingaVal = normalizeExamChoice("telinga", p.telinga || p.serumen);
  const gigiVal = normalizeExamChoice("gigi", p.gigi);

  document.getElementById("input-mata").value = mataVal;
  document.getElementById("input-ket-mata").value = p.ket_mata || getDefaultExamKeterangan("mata", mataVal);

  document.getElementById("input-telinga").value = telingaVal;
  document.getElementById("input-ket-telinga").value = p.ket_telinga || getDefaultExamKeterangan("telinga", telingaVal);

  document.getElementById("input-gigi").value = gigiVal;
  document.getElementById("input-ket-gigi").value = p.ket_gigi || getDefaultExamKeterangan("gigi", gigiVal);

  document.getElementById("input-catatan-petugas").value = p.catatan_petugas || "";

  if (isEditingExisting) {
    document.getElementById("form-mode-title").textContent = `Pemeriksaan: ${p.nama || "Pasien"}`;
    document.getElementById("form-editing-badge").classList.remove("hidden");
  } else {
    document.getElementById("form-mode-title").textContent = "Input Data Kesehatan Pasien";
    document.getElementById("form-editing-badge").classList.add("hidden");
  }

  handleNIKInputChange();
  updateAgeField();
  calculateMedicalMetrics();
  saveDraftForm();
}

// ==================== DRAFT AUTO-SAVE ====================
function saveDraftForm() {
  const draft = {
    editingId: document.getElementById("editing-patient-id").value,
    nik: document.getElementById("input-nik").value,
    nama: document.getElementById("input-nama").value,
    jk: document.getElementById("input-jk").value,
    tanggal_lahir: document.getElementById("input-tgl-lahir").value,
    alamat: document.getElementById("input-alamat").value,
    tb: document.getElementById("input-tb").value,
    bb: document.getElementById("input-bb").value,
    sistol: document.getElementById("input-sistol").value,
    diastol: document.getElementById("input-diastol").value,
    hb: document.getElementById("input-hb").value,
    gds: document.getElementById("input-gds").value,
    mata: document.getElementById("input-mata").value,
    ket_mata: document.getElementById("input-ket-mata").value,
    telinga: document.getElementById("input-telinga").value,
    ket_telinga: document.getElementById("input-ket-telinga").value,
    gigi: document.getElementById("input-gigi").value,
    ket_gigi: document.getElementById("input-ket-gigi").value,
    catatan_petugas: document.getElementById("input-catatan-petugas").value
  };

  const hasContent = draft.nik || draft.nama || draft.alamat || draft.tb || draft.bb || draft.sistol || draft.hb || draft.gds;
  if (hasContent) {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch (e) {}
    saveToIDB(DRAFT_KEY, draft);
    document.getElementById("nav-draft-dot").classList.remove("hidden");
    const mobDot = document.getElementById("mobile-draft-dot");
    if (mobDot) mobDot.classList.remove("hidden");
  }
}

async function restoreDraftFormIfAny() {
  const lsDraft = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
  const idbDraft = await loadFromIDB(DRAFT_KEY);
  const draft = lsDraft || idbDraft;
  if (!draft) return;

  const hasContent = draft.nik || draft.nama || draft.alamat || draft.tb || draft.bb || draft.sistol || draft.hb || draft.gds;
  if (!hasContent) return;

  fillFormWithPatientObject({ ...draft, id: draft.editingId }, Boolean(draft.editingId));
  document.getElementById("nav-draft-dot").classList.remove("hidden");
  const mobDot = document.getElementById("mobile-draft-dot");
  if (mobDot) mobDot.classList.remove("hidden");
  document.getElementById("draft-recovery-banner").classList.remove("hidden");
  document.getElementById("draft-recovery-desc").textContent =
    `Isian ${draft.nama ? `atas nama "${draft.nama}"` : "terakhir Anda"} dipulihkan otomatis.`;
}

function clearDraftForm(notify = false) {
  localStorage.removeItem(DRAFT_KEY);
  saveToIDB(DRAFT_KEY, null);
  document.getElementById("health-form").reset();
  document.getElementById("editing-patient-id").value = "";
  document.getElementById("input-umur").value = "";
  document.getElementById("form-mode-title").textContent = "Input Data Kesehatan Pasien";
  document.getElementById("form-editing-badge").classList.add("hidden");
  document.getElementById("nav-draft-dot").classList.add("hidden");
  const mobDot = document.getElementById("mobile-draft-dot");
  if (mobDot) mobDot.classList.add("hidden");
  document.getElementById("draft-recovery-banner").classList.add("hidden");
  document.getElementById("duplicate-nik-alert").classList.add("hidden");
  matchedExistingIdByNIK = null;
  initExamDefaultDescriptions();
  handleNIKInputChange();
  calculateMedicalMetrics();
  if (notify) showToast("Form dan draft berhasil dikosongkan.", "info");
}

// ==================== SUBMIT FORM PASIEN ====================
async function handleFormSubmit(e) {
  e.preventDefault();
  const editingId = Number(document.getElementById("editing-patient-id").value);

  const rawPayload = {
    id: editingId || Date.now(),
    nik: document.getElementById("input-nik").value,
    nama: document.getElementById("input-nama").value,
    jk: document.getElementById("input-jk").value,
    tanggal_lahir: document.getElementById("input-tgl-lahir").value,
    alamat: document.getElementById("input-alamat").value,
    tb: document.getElementById("input-tb").value,
    bb: document.getElementById("input-bb").value,
    sistol: document.getElementById("input-sistol").value,
    diastol: document.getElementById("input-diastol").value,
    hb: document.getElementById("input-hb").value,
    gds: document.getElementById("input-gds").value,
    mata: document.getElementById("input-mata").value,
    ket_mata: document.getElementById("input-ket-mata").value,
    telinga: document.getElementById("input-telinga").value,
    ket_telinga: document.getElementById("input-ket-telinga").value,
    gigi: document.getElementById("input-gigi").value,
    ket_gigi: document.getElementById("input-ket-gigi").value,
    catatan_petugas: document.getElementById("input-catatan-petugas").value,
    status: "Sudah Diperiksa",
    tanggal_periksa: new Date().toISOString().slice(0, 10)
  };

  const finalRecord = enrichPatientRecord(rawPayload);

  if (editingId) {
    const idx = records.findIndex(r => r.id === editingId);
    if (idx !== -1) records[idx] = finalRecord;
    else records.unshift(finalRecord);
  } else {
    records.unshift(finalRecord);
  }

  persistAllState("Data Pasien Tersimpan");
  clearDraftForm(false);
  refreshAllViews();

  if (appSettings.sheetUrl) {
    try {
      await fetch(appSettings.sheetUrl, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(finalRecord)
      });
      showToast(`Data "${finalRecord.nama}" tersimpan & dikirim ke Google Sheets!`, "success");
    } catch (err) {
      showToast("Tersimpan aman di perangkat. Gagal kirim ke Google Sheets.", "warning");
    }
  } else {
    showToast(`Data pemeriksaan "${finalRecord.nama}" berhasil disimpan!`, "success");
  }

  switchTab("tabel");
}

// ==================== EDIT, DETAIL & DELETE PASIEN ====================
function startExaminePatient(id) {
  const patient = records.find(r => r.id === id);
  if (!patient) return;
  fillFormWithPatientObject(patient, true);
  switchTab("input");
  showToast(`Memuat data "${patient.nama}" ke form pemeriksaan.`, "info");
}

function openPatientDetail(id) {
  const r = records.find(rec => rec.id === id);
  if (!r) return;

  const isDone = r.status === "Sudah Diperiksa";
  const statusEl = document.getElementById("detail-status-pill");
  statusEl.textContent = r.status;
  statusEl.className = `inline-block px-2.5 py-0.5 rounded-lg text-[11px] font-bold mb-1.5 ${isDone ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`;

  document.getElementById("detail-nama").textContent = r.nama;
  document.getElementById("detail-meta").textContent =
    `NIK: ${r.nik || "-"} • ${r.jk} • Lahir: ${r.tanggal_lahir} (${r.umur} Thn) • ${r.alamat}`;

  const body = document.getElementById("detail-body");
  body.innerHTML = `
    <div class="p-3.5 rounded-2xl bg-brand-50/70 border border-brand-100">
      <div class="font-bold text-brand-700 mb-1">Ringkasan Klinis</div>
      <div class="text-slate-700">${escapeHtml(r.ket_keseluruhan)}</div>
      ${r.catatan_petugas ? `<div class="mt-1.5 text-slate-800 font-semibold">Catatan Petugas: ${escapeHtml(r.catatan_petugas)}</div>` : ""}
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div class="p-3.5 rounded-2xl bg-surface border border-slate-200/70">
        <div class="flex items-center justify-between mb-1">
          <strong class="text-slate-800">TB / BB / IMT</strong>
          ${getStatusBadge(r.kategori_imt)}
        </div>
        <div class="text-sm font-extrabold text-slate-800">${r.tb || "-"} cm / ${r.bb || "-"} kg &rarr; IMT ${r.imt || "-"}</div>
        <p class="text-[11px] text-slate-500 mt-1">${escapeHtml(r.ket_imt)}</p>
      </div>

      <div class="p-3.5 rounded-2xl bg-surface border border-slate-200/70">
        <div class="flex items-center justify-between mb-1">
          <strong class="text-slate-800">Tekanan Darah (TD)</strong>
          ${getStatusBadge(r.kategori_td)}
        </div>
        <div class="text-sm font-extrabold text-slate-800">${r.td ? `${escapeHtml(r.td)} mmHg` : "-"}</div>
        <p class="text-[11px] text-slate-500 mt-1">${escapeHtml(r.ket_td)}</p>
      </div>

      <div class="p-3.5 rounded-2xl bg-surface border border-slate-200/70">
        <div class="flex items-center justify-between mb-1">
          <strong class="text-slate-800">Hemoglobin (HB)</strong>
          ${getStatusBadge(r.kategori_hb)}
        </div>
        <div class="text-sm font-extrabold text-slate-800">${r.hb ? `${r.hb} g/dL` : "-"}</div>
        <p class="text-[11px] text-slate-500 mt-1">${escapeHtml(r.ket_hb)}</p>
      </div>

      <div class="p-3.5 rounded-2xl bg-surface border border-slate-200/70">
        <div class="flex items-center justify-between mb-1">
          <strong class="text-slate-800">Gula Darah Sewaktu (GDS)</strong>
          ${getStatusBadge(r.kategori_gds)}
        </div>
        <div class="text-sm font-extrabold text-slate-800">${r.gds ? `${r.gds} mg/dL` : "-"}</div>
        <p class="text-[11px] text-slate-500 mt-1">${escapeHtml(r.ket_gds)}</p>
      </div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <div class="p-3.5 rounded-2xl bg-surface border border-slate-200/70">
        <strong class="text-slate-800 block mb-1">Pemeriksaan Mata</strong>
        <div class="font-bold text-brand-700">${escapeHtml(r.mata)}</div>
        <p class="text-[11px] text-slate-500 mt-1">${escapeHtml(r.ket_mata)}</p>
      </div>
      <div class="p-3.5 rounded-2xl bg-surface border border-slate-200/70">
        <strong class="text-slate-800 block mb-1">Pemeriksaan Telinga</strong>
        <div class="font-bold text-amber-700">${escapeHtml(r.telinga)}</div>
        <p class="text-[11px] text-slate-500 mt-1">${escapeHtml(r.ket_telinga)}</p>
      </div>
      <div class="p-3.5 rounded-2xl bg-surface border border-slate-200/70">
        <strong class="text-slate-800 block mb-1">Pemeriksaan Gigi</strong>
        <div class="font-bold text-emerald-700">${escapeHtml(r.gigi)}</div>
        <p class="text-[11px] text-slate-500 mt-1">${escapeHtml(r.ket_gigi)}</p>
      </div>
    </div>
  `;

  document.getElementById("detail-edit-btn").onclick = () => {
    closeDetailModal();
    startExaminePatient(r.id);
  };
  document.getElementById("detail-modal").classList.remove("hidden");
}

function closeDetailModal() {
  document.getElementById("detail-modal").classList.add("hidden");
}

function promptDeleteSinglePatient(id) {
  const p = records.find(r => r.id === id);
  if (!p) return;
  pendingDeleteIds = [id];
  document.getElementById("delete-modal-desc").textContent = `Hapus data pasien atas nama "${p.nama}"?`;
  document.getElementById("delete-modal").classList.remove("hidden");
}

function confirmDeleteSelectedOrAll() {
  const checked = Array.from(document.querySelectorAll(".patient-row-checkbox:checked"));
  const uniqueIds = [...new Set(checked.map(cb => Number(cb.value)))];
  if (uniqueIds.length === 0) {
    showToast("Centang pasien yang ingin dihapus terlebih dahulu.", "warning");
    return;
  }
  pendingDeleteIds = uniqueIds;
  document.getElementById("delete-modal-desc").textContent = `Hapus ${pendingDeleteIds.length} data pasien terpilih?`;
  document.getElementById("delete-modal").classList.remove("hidden");
}

function closeDeleteModal() {
  document.getElementById("delete-modal").classList.add("hidden");
  pendingDeleteIds = [];
}

document.getElementById("confirm-delete-btn").addEventListener("click", function () {
  if (pendingDeleteIds.length > 0) {
    const count = pendingDeleteIds.length;
    records = records.filter(r => !pendingDeleteIds.includes(r.id));
    persistAllState("Data Dihapus");
    refreshAllViews();
    showToast(`${count} data pasien berhasil dihapus.`, "success");
  }
  closeDeleteModal();
});

function toggleSelectAllPatients(cb) {
  document.querySelectorAll(".patient-row-checkbox").forEach(el => {
    el.checked = cb.checked;
  });
}

// ==================== RENDERING DASHBOARD, TABLES & CHARTS ====================
function refreshAllViews() {
  updateKPIs();
  renderRecentTable();
  renderFullTable();
  renderCalendarQueueList();
  renderAllCharts();
}

function updateKPIs() {
  const total = records.length;
  const examined = records.filter(r => r.status === "Sudah Diperiksa");
  const exCount = examined.length;
  const pendingCount = total - exCount;

  const tdTinggi = examined.filter(r => r.kategori_td.includes("Tinggi")).length;
  const gdsTinggi = examined.filter(r => r.kategori_gds.includes("Tinggi")).length;
  const anemia = examined.filter(r => r.kategori_hb.includes("Anemia")).length;
  const riskCount = examined.filter(r => r.has_risk).length;

  const selesaiPct = total ? Math.round((exCount / total) * 100) : 0;

  document.getElementById("kpi-total").textContent = total;
  document.getElementById("kpi-belum-periksa").textContent = `${pendingCount} antrean`;

  document.getElementById("kpi-selesai").textContent = exCount;
  document.getElementById("kpi-selesai-pct").textContent = `${selesaiPct}% selesai`;

  document.getElementById("kpi-risiko").textContent = riskCount;
  document.getElementById("kpi-risiko-pct").textContent = exCount ? `${Math.round((riskCount / exCount) * 100)}% dari diperiksa` : "0%";

  document.getElementById("profile-stat-total").textContent = total;
  document.getElementById("donut-center-pct").textContent = `${selesaiPct}%`;
  document.getElementById("stat-td-tinggi").textContent = tdTinggi;
  document.getElementById("stat-gds-tinggi").textContent = gdsTinggi;
  document.getElementById("stat-anemia").textContent = anemia;

  const navBadge = document.getElementById("nav-pending-badge");
  const mobBadge = document.getElementById("mobile-pending-badge");
  const bellDot = document.getElementById("header-notif-dot");
  if (pendingCount > 0) {
    navBadge.textContent = pendingCount;
    navBadge.classList.remove("hidden");
    if (mobBadge) {
      mobBadge.textContent = pendingCount;
      mobBadge.classList.remove("hidden");
    }
    bellDot.classList.remove("hidden");
  } else {
    navBadge.classList.add("hidden");
    if (mobBadge) mobBadge.classList.add("hidden");
    bellDot.classList.add("hidden");
  }

  const tdNormPct = exCount ? Math.round((examined.filter(r => r.kategori_td === "Normal").length / exCount) * 100) : 0;
  const gdsNormPct = exCount ? Math.round((examined.filter(r => r.kategori_gds.startsWith("Normal")).length / exCount) * 100) : 0;
  const hbNormPct = exCount ? Math.round((examined.filter(r => r.kategori_hb === "Normal").length / exCount) * 100) : 0;
  const fisikNormPct = exCount ? Math.round((examined.filter(r =>
    r.mata === "Normal (Tidak Berkacamata)" &&
    r.telinga === "Bersih / Normal" &&
    r.gigi === "Sehat / Tidak Bermasalah"
  ).length / exCount) * 100) : 0;

  document.getElementById("prog-td-text").textContent = `${tdNormPct}%`;
  document.getElementById("prog-td-bar").style.width = `${tdNormPct}%`;

  document.getElementById("prog-gds-text").textContent = `${gdsNormPct}%`;
  document.getElementById("prog-gds-bar").style.width = `${gdsNormPct}%`;

  document.getElementById("prog-hb-text").textContent = `${hbNormPct}%`;
  document.getElementById("prog-hb-bar").style.width = `${hbNormPct}%`;

  document.getElementById("prog-fisik-text").textContent = `${fisikNormPct}%`;
  document.getElementById("prog-fisik-bar").style.width = `${fisikNormPct}%`;
}

function getStatusBadge(label) {
  if (!label || label === "-") return '<span class="text-slate-300 text-xs">-</span>';
  const lower = label.toLowerCase();
  if (lower.includes("normal") || lower.includes("sehat") || lower.includes("bersih") || lower === "sudah diperiksa") {
    return `<span class="inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-50 text-emerald-700">${escapeHtml(label)}</span>`;
  }
  if (lower.includes("ringan") || lower.includes("kurus ringan") || lower.includes("gemuk") || lower.includes("pra-hipertensi") || lower.includes("hipotensi") || lower.includes("rendah") || lower === "belum diperiksa") {
    return `<span class="inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-50 text-amber-700">${escapeHtml(label)}</span>`;
  }
  if (lower.includes("tinggi") || lower.includes("berat") || lower.includes("sedang") || lower.includes("obesitas")) {
    return `<span class="inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold bg-rose-50 text-rose-700">${escapeHtml(label)}</span>`;
  }
  return `<span class="inline-block px-2 py-0.5 rounded-lg text-[10px] font-bold bg-blue-50 text-brand-700">${escapeHtml(label)}</span>`;
}

function renderRecentTable() {
  const tbody = document.getElementById("recent-table-body");
  const mobileWrap = document.getElementById("recent-cards-mobile");
  const slice = records.slice(0, 6);

  if (slice.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-slate-400 text-xs">Belum ada data pasien. Upload Excel/Foto atau input manual.</td></tr>`;
    if (mobileWrap) {
      mobileWrap.innerHTML = `<div class="py-6 text-center text-slate-400 text-xs">Belum ada data pasien. Upload Excel/Foto atau input manual.</div>`;
    }
    return;
  }

  tbody.innerHTML = slice.map(r => {
    const isDone = r.status === "Sudah Diperiksa";
    return `
      <tr class="hover:bg-surface/70 transition-colors">
        <td class="py-3 px-3">
          <div class="font-bold text-slate-800 text-xs sm:text-sm">${escapeHtml(r.nama)}</div>
          <div class="text-[11px] text-slate-400 font-mono">${r.nik ? escapeHtml(r.nik) : "Tanpa NIK"} • ${escapeHtml(r.jk)}</div>
        </td>
        <td class="py-3 px-3">${getStatusBadge(r.status)}</td>
        <td class="py-3 px-3 text-xs">
          ${isDone && r.imt ? `<div class="font-bold">${r.imt}</div>${getStatusBadge(r.kategori_imt)}` : '<span class="text-slate-400">-</span>'}
        </td>
        <td class="py-3 px-3 text-xs">
          ${isDone ? `TD: <strong>${escapeHtml(r.td || "-")}</strong> • HB: <strong>${r.hb || "-"}</strong> • GDS: <strong>${r.gds || "-"}</strong>` : '<span class="text-slate-400">Menunggu</span>'}
        </td>
        <td class="py-3 px-3 text-[11px] text-slate-600">
          ${isDone ? `${escapeHtml(r.mata.split(" ")[0])} / ${escapeHtml(r.telinga.split(" ")[0])} / ${escapeHtml(r.gigi.split(" ")[0])}` : "-"}
        </td>
        <td class="py-3 px-3 text-right">
          <div class="inline-flex items-center gap-1">
            <button onclick="openPatientDetail(${r.id})" class="px-2.5 py-1.5 rounded-xl bg-surface hover:bg-slate-200 text-slate-700 text-[11px] font-bold">Detail</button>
            <button onclick="startExaminePatient(${r.id})" class="px-2.5 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-600 text-brand-600 hover:text-white text-[11px] font-bold transition-all">
              ${isDone ? "Edit" : "Periksa"}
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join("");

  if (mobileWrap) {
    mobileWrap.innerHTML = slice.map(r => {
      const isDone = r.status === "Sudah Diperiksa";
      return `
        <div class="p-3.5 rounded-2xl bg-surface/80 border border-slate-200/70 space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="font-bold text-slate-800 text-sm truncate">${escapeHtml(r.nama)}</div>
              <div class="text-[11px] text-slate-400 font-mono truncate">${r.nik ? escapeHtml(r.nik) : "Tanpa NIK"} • ${escapeHtml(r.jk)}</div>
            </div>
            ${getStatusBadge(r.status)}
          </div>
          <div class="text-[11px] text-slate-600">
            ${isDone
              ? `IMT: <strong>${r.imt || "-"}</strong> • TD: <strong>${escapeHtml(r.td || "-")}</strong> • HB: <strong>${r.hb || "-"}</strong> • GDS: <strong>${r.gds || "-"}</strong>`
              : `<span class="text-slate-400">Menunggu pengisian hasil pemeriksaan</span>`}
          </div>
          <div class="flex items-center justify-end gap-2 pt-1">
            <button onclick="openPatientDetail(${r.id})" class="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold">Detail</button>
            <button onclick="startExaminePatient(${r.id})" class="px-3 py-1.5 rounded-xl bg-brand-600 text-white text-xs font-bold">${isDone ? "Edit" : "Periksa"}</button>
          </div>
        </div>
      `;
    }).join("");
  }
}

function renderFullTable() {
  const tbody = document.getElementById("full-table-body");
  const mobileWrap = document.getElementById("full-cards-mobile");
  const filter = document.getElementById("filter-kategori").value;
  const search = document.getElementById("global-search").value.toLowerCase().trim();

  const filtered = records.filter(r => {
    const matchSearch = !search ||
      r.nama.toLowerCase().includes(search) ||
      (r.nik || "").toLowerCase().includes(search) ||
      (r.alamat || "").toLowerCase().includes(search) ||
      (r.ket_keseluruhan || "").toLowerCase().includes(search);

    if (!matchSearch) return false;

    const isDone = r.status === "Sudah Diperiksa";
    if (filter === "BELUM_PERIKSA") return !isDone;
    if (filter === "SUDAH_PERIKSA") return isDone;
    if (filter === "TD_TINGGI") return r.kategori_td.includes("Tinggi");
    if (filter === "GDS_TINGGI") return r.kategori_gds.includes("Tinggi");
    if (filter === "ANEMIA") return r.kategori_hb.includes("Anemia");
    if (filter === "IMT_RISK") return r.kategori_imt && r.kategori_imt !== "-" && r.kategori_imt !== "Normal";
    if (filter === "FISIK_TEMUAN") return (
      r.mata !== "Normal (Tidak Berkacamata)" ||
      r.telinga !== "Bersih / Normal" ||
      r.gigi !== "Sehat / Tidak Bermasalah"
    );
    return true;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="py-10 text-center text-slate-400">Tidak ada data pasien yang cocok dengan pencarian/filter.</td></tr>`;
    if (mobileWrap) {
      mobileWrap.innerHTML = `<div class="py-8 text-center text-slate-400 text-xs">Tidak ada data pasien yang cocok dengan pencarian/filter.</div>`;
    }
    return;
  }

  tbody.innerHTML = filtered.map(r => {
    const isDone = r.status === "Sudah Diperiksa";
    return `
      <tr class="hover:bg-surface/60 transition-colors">
        <td class="py-3.5 px-2.5 text-center">
          <input type="checkbox" value="${r.id}" class="patient-row-checkbox rounded border-slate-300" />
        </td>
        <td class="py-3.5 px-2.5">
          <div class="font-bold text-slate-800">${escapeHtml(r.nama)}</div>
          <div class="text-[11px] font-mono text-brand-600">${r.nik ? escapeHtml(r.nik) : "Tanpa NIK"}</div>
          <div class="text-[11px] text-slate-400">${escapeHtml(r.jk)} • ${r.umur !== "-" ? `${r.umur} Thn` : r.tanggal_lahir} • ${escapeHtml(r.alamat)}</div>
        </td>
        <td class="py-3.5 px-2.5">${getStatusBadge(r.status)}</td>
        <td class="py-3.5 px-2.5">
          ${isDone && (r.tb || r.bb) ? `
            <div class="font-semibold">${r.tb || "-"} cm / ${r.bb || "-"} kg</div>
            <div class="mt-0.5">IMT: <strong>${r.imt || "-"}</strong> ${getStatusBadge(r.kategori_imt)}</div>
          ` : '<span class="text-slate-400">-</span>'}
        </td>
        <td class="py-3.5 px-2.5 space-y-1">
          ${isDone ? `
            <div>TD: <strong>${escapeHtml(r.td || "-")}</strong> ${getStatusBadge(r.kategori_td)}</div>
            <div>HB: <strong>${r.hb || "-"}</strong> ${getStatusBadge(r.kategori_hb)}</div>
            <div>GDS: <strong>${r.gds || "-"}</strong> ${getStatusBadge(r.kategori_gds)}</div>
          ` : '<span class="text-slate-400">Menunggu pemeriksaan</span>'}
        </td>
        <td class="py-3.5 px-2.5 space-y-1 text-[11px]">
          ${isDone ? `
            <div><strong>Mata:</strong> ${escapeHtml(r.mata)}</div>
            <div><strong>Telinga:</strong> ${escapeHtml(r.telinga)}</div>
            <div><strong>Gigi:</strong> ${escapeHtml(r.gigi)}</div>
          ` : "-"}
        </td>
        <td class="py-3.5 px-2.5 text-right">
          <div class="inline-flex items-center gap-1">
            <button onclick="openPatientDetail(${r.id})" class="px-2.5 py-1.5 rounded-xl bg-surface hover:bg-slate-200 text-slate-700 font-bold" title="Lihat Keterangan Lengkap">
              Detail
            </button>
            <button onclick="startExaminePatient(${r.id})" class="px-2.5 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold shadow-sm">
              ${isDone ? "Edit" : "Periksa"}
            </button>
            <button onclick="promptDeleteSinglePatient(${r.id})" class="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white transition-all" title="Hapus">
              <i class="ph-bold ph-trash text-sm"></i>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join("");

  if (mobileWrap) {
    mobileWrap.innerHTML = filtered.map(r => {
      const isDone = r.status === "Sudah Diperiksa";
      return `
        <div class="p-4 rounded-2xl bg-surface/80 border border-slate-200/80 space-y-2.5">
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-start gap-2.5 min-w-0">
              <input type="checkbox" value="${r.id}" class="patient-row-checkbox mt-1 rounded border-slate-300 shrink-0" />
              <div class="min-w-0">
                <div class="font-bold text-slate-800 text-sm">${escapeHtml(r.nama)}</div>
                <div class="text-[11px] font-mono text-brand-600">${r.nik ? escapeHtml(r.nik) : "Tanpa NIK"}</div>
                <div class="text-[11px] text-slate-400">${escapeHtml(r.jk)} • ${r.umur !== "-" ? `${r.umur} Thn` : r.tanggal_lahir}</div>
              </div>
            </div>
            ${getStatusBadge(r.status)}
          </div>

          <div class="text-[11px] text-slate-500 truncate">${escapeHtml(r.alamat)}</div>

          ${isDone ? `
            <div class="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-white border border-slate-200/60 text-[11px]">
              <div><span class="text-slate-400">IMT:</span> <strong>${r.imt || "-"}</strong> (${escapeHtml(r.kategori_imt)})</div>
              <div><span class="text-slate-400">TD:</span> <strong>${escapeHtml(r.td || "-")}</strong></div>
              <div><span class="text-slate-400">HB:</span> <strong>${r.hb || "-"}</strong></div>
              <div><span class="text-slate-400">GDS:</span> <strong>${r.gds || "-"}</strong></div>
            </div>
            <div class="text-[11px] text-slate-600">
              <strong>Mata:</strong> ${escapeHtml(r.mata)} • <strong>Telinga:</strong> ${escapeHtml(r.telinga)} • <strong>Gigi:</strong> ${escapeHtml(r.gigi)}
            </div>
          ` : `<div class="text-[11px] text-amber-700 bg-amber-50 px-2.5 py-1.5 rounded-xl">Menunggu pemeriksaan medis</div>`}

          <div class="flex items-center justify-end gap-2 pt-1">
            <button onclick="openPatientDetail(${r.id})" class="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold">Detail</button>
            <button onclick="startExaminePatient(${r.id})" class="px-3 py-1.5 rounded-xl bg-brand-600 text-white text-xs font-bold">${isDone ? "Edit" : "Periksa"}</button>
            <button onclick="promptDeleteSinglePatient(${r.id})" class="p-2 rounded-xl bg-rose-50 text-rose-600" title="Hapus"><i class="ph-bold ph-trash text-sm"></i></button>
          </div>
        </div>
      `;
    }).join("");
  }
}

function handleSearch() {
  renderFullTable();
}

// ==================== CHART.JS ====================
function createOrUpdateChart(canvasId, config) {
  const ctx = document.getElementById(canvasId);
  if (!ctx || typeof Chart === "undefined") return;
  if (chartInstances[canvasId]) {
    chartInstances[canvasId].destroy();
  }
  chartInstances[canvasId] = new Chart(ctx, config);
}

function renderAllCharts() {
  const examined = records.filter(r => r.status === "Sudah Diperiksa");
  const pending = records.length - examined.length;

  createOrUpdateChart("dashDonutChart", {
    type: "doughnut",
    data: {
      labels: ["Sudah Diperiksa", "Antrean"],
      datasets: [{
        data: [examined.length || 0, pending || (examined.length === 0 ? 1 : 0)],
        backgroundColor: ["#3F63F0", "#E2E8F0"],
        borderWidth: 0
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "74%",
      plugins: { legend: { display: false }, tooltip: { enabled: records.length > 0 } }
    }
  });

  const imtCounts = [
    examined.filter(r => r.kategori_imt.includes("Kurus")).length,
    examined.filter(r => r.kategori_imt === "Normal").length,
    examined.filter(r => r.kategori_imt === "Gemuk").length,
    examined.filter(r => r.kategori_imt === "Obesitas").length
  ];
  createOrUpdateChart("chart-imt", {
    type: "doughnut",
    data: {
      labels: ["Kurus", "Normal", "Gemuk", "Obesitas"],
      datasets: [{ data: imtCounts, backgroundColor: ["#F59E0B", "#10B981", "#FB923C", "#F43F5E"] }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } }
  });

  createOrUpdateChart("chart-td", {
    type: "pie",
    data: {
      labels: ["Rendah", "Normal", "Pra-Hipertensi", "Tinggi"],
      datasets: [{
        data: [
          examined.filter(r => r.kategori_td.includes("Rendah")).length,
          examined.filter(r => r.kategori_td === "Normal").length,
          examined.filter(r => r.kategori_td === "Pra-Hipertensi").length,
          examined.filter(r => r.kategori_td.includes("Tinggi")).length
        ],
        backgroundColor: ["#38BDF8", "#10B981", "#F59E0B", "#F43F5E"]
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } }
  });

  createOrUpdateChart("chart-gds", {
    type: "pie",
    data: {
      labels: ["Rendah (<70)", "Normal (70-199)", "Tinggi (≥200)"],
      datasets: [{
        data: [
          examined.filter(r => r.kategori_gds.includes("Rendah")).length,
          examined.filter(r => r.kategori_gds.startsWith("Normal")).length,
          examined.filter(r => r.kategori_gds.includes("Tinggi")).length
        ],
        backgroundColor: ["#38BDF8", "#10B981", "#F59E0B"]
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } }
  });

  createOrUpdateChart("chart-hb", {
    type: "doughnut",
    data: {
      labels: ["Normal", "Anemia Ringan", "Anemia Sedang/Berat"],
      datasets: [{
        data: [
          examined.filter(r => r.kategori_hb === "Normal").length,
          examined.filter(r => r.kategori_hb === "Anemia Ringan").length,
          examined.filter(r => r.kategori_hb === "Anemia Sedang" || r.kategori_hb === "Anemia Berat").length
        ],
        backgroundColor: ["#10B981", "#F59E0B", "#E11D48"]
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } }
  });

  createOrUpdateChart("chart-telinga-gigi", {
    type: "bar",
    data: {
      labels: ["Telinga", "Gigi"],
      datasets: [
        {
          label: "Normal / Sehat",
          data: [
            examined.filter(r => r.telinga === "Bersih / Normal").length,
            examined.filter(r => r.gigi === "Sehat / Tidak Bermasalah").length
          ],
          backgroundColor: "#3F63F0",
          borderRadius: 6
        },
        {
          label: "Ada Temuan",
          data: [
            examined.filter(r => r.telinga !== "Bersih / Normal").length,
            examined.filter(r => r.gigi !== "Sehat / Tidak Bermasalah").length
          ],
          backgroundColor: "#F43F5E",
          borderRadius: 6
        }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } }
  });

  createOrUpdateChart("chart-mata", {
    type: "doughnut",
    data: {
      labels: ["Normal", "Kacamata", "Gangguan / Keluhan"],
      datasets: [{
        data: [
          examined.filter(r => r.mata === "Normal (Tidak Berkacamata)").length,
          examined.filter(r => r.mata === "Menggunakan Kacamata").length,
          examined.filter(r => r.mata !== "Normal (Tidak Berkacamata)" && r.mata !== "Menggunakan Kacamata").length
        ],
        backgroundColor: ["#14B8A6", "#6366F1", "#F59E0B"]
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } } }
  });
}

// ==================== MEDICAL GUIDE MODAL ====================
function openMedicalGuideModal() {
  const container = document.getElementById("guide-modal-content");
  container.innerHTML = MEDICAL_GUIDE_ITEMS.map(item => `
    <div class="p-4 rounded-2xl bg-surface border border-slate-200/80 space-y-2.5">
      <div class="flex items-center justify-between">
        <h4 class="font-extrabold text-slate-800 text-sm">${escapeHtml(item.title)}</h4>
        <span class="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-white border border-slate-200 text-slate-600">${escapeHtml(item.unit)}</span>
      </div>
      <div class="space-y-1.5">
        ${item.ranges.map(rng => `
          <div class="p-2 rounded-xl bg-white text-xs">
            <div class="flex items-center justify-between font-bold text-slate-800">
              <span>${escapeHtml(rng.label)}</span>
              <span class="text-brand-600">${escapeHtml(rng.val)}</span>
            </div>
            <p class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(rng.desc)}</p>
          </div>
        `).join("")}
      </div>
    </div>
  `).join("");
  document.getElementById("guide-modal").classList.remove("hidden");
}

function closeMedicalGuideModal() {
  document.getElementById("guide-modal").classList.add("hidden");
}

// ==================== EXPORT, BACKUP & GOOGLE SHEETS ====================
function handleExportExcel() {
  const filename = exportPatientsToXLSX(records, appSettings.locationName);
  if (filename) {
    showToast(`File Excel "${filename}" berhasil diunduh!`, "success");
  } else {
    showToast("Berhasil mengekspor laporan dalam format CSV.", "success");
  }
}

function handleExportCSV() {
  exportPatientsToCSV(records, appSettings.locationName);
  showToast("File CSV berhasil diunduh (NIK & UTF-8 aman dibuka di Excel).", "success");
}

function openBackupModal() {
  document.getElementById("backup-modal").classList.remove("hidden");
}
function closeBackupModal() {
  document.getElementById("backup-modal").classList.add("hidden");
}

function downloadJSONBackup() {
  const payload = {
    app: "Kesehatan Kita",
    exportedAt: new Date().toISOString(),
    settings: appSettings,
    records
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Backup_Kesehatan_Kita_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("File backup JSON berhasil diunduh!", "success");
}

function restoreJSONBackup(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (Array.isArray(parsed.records)) {
        records = parsed.records.map(enrichPatientRecord);
        if (parsed.settings) appSettings = { ...appSettings, ...parsed.settings };
        persistAllState("Backup Dipulihkan");
        applyWorkplaceProfileUI();
        updateSheetStatusUI();
        refreshAllViews();
        closeBackupModal();
        showToast(`Berhasil memulihkan ${records.length} data pasien!`, "success");
      } else {
        showToast("Format file backup tidak valid.", "warning");
      }
    } catch (err) {
      showToast("Gagal membaca file backup JSON.", "warning");
    }
  };
  reader.readAsText(file);
  event.target.value = "";
}

function openSheetModal() {
  document.getElementById("apps-script-url").value = appSettings.sheetUrl || "";
  document.getElementById("sheet-modal").classList.remove("hidden");
}
function closeSheetModal() {
  document.getElementById("sheet-modal").classList.add("hidden");
}

function saveSheetUrl() {
  appSettings.sheetUrl = document.getElementById("apps-script-url").value.trim();
  persistAllState("Koneksi Sheets Disimpan");
  updateSheetStatusUI();
  closeSheetModal();
  if (appSettings.sheetUrl) {
    showToast("URL Google Apps Script tersimpan!", "success");
  } else {
    showToast("Koneksi Google Sheets dilepas (Mode Lokal).", "info");
  }
}

function updateSheetStatusUI() {
  const dot = document.getElementById("status-dot");
  const text = document.getElementById("status-text");
  if (appSettings.sheetUrl) {
    dot.className = "w-2.5 h-2.5 rounded-full bg-emerald-500";
    text.textContent = "Google Sheets Aktif";
    text.className = "text-emerald-700";
  } else {
    dot.className = "w-2.5 h-2.5 rounded-full bg-amber-400";
    text.textContent = "Mode Lokal";
    text.className = "text-slate-600";
  }
}

// ==================== TOAST ====================
function showToast(message, type = "info") {
  const container = document.getElementById("toast-container");
  const toast = document.createElement("div");
  const colors = {
    success: "bg-emerald-600 text-white",
    warning: "bg-amber-500 text-white",
    info: "bg-brand-600 text-white"
  };
  toast.className = `${colors[type] || colors.info} px-4 py-3 rounded-2xl shadow-lg text-xs font-semibold flex items-center justify-between gap-3 pointer-events-auto transition-all`;
  toast.innerHTML = `<span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    setTimeout(() => toast.remove(), 300);
  }, 3600);
}
