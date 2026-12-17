/* Kesehatan Kita — Excel/CSV Importer, Smart Photo/Text OCR Parser & Excel Exporter */

const INDONESIAN_MONTHS = {
  januari: 1, jan: 1,
  februari: 2, feb: 2, pebruari: 2,
  maret: 3, mar: 3,
  april: 4, apr: 4,
  mei: 5, may: 5,
  juni: 6, jun: 6,
  juli: 7, jul: 7,
  agustus: 8, agt: 8, agu: 8, aug: 8,
  september: 9, sep: 9, sept: 9,
  oktober: 10, okt: 10, oct: 10,
  november: 11, nov: 11, nop: 11,
  desember: 12, des: 12, dec: 12
};

function parseFlexibleNumber(val) {
  if (val === null || val === undefined || val === "") return "";
  if (typeof val === "number") return isNaN(val) ? "" : val;
  const cleaned = String(val).replace(",", ".").match(/-?\d+(\.\d+)?/);
  return cleaned ? parseFloat(cleaned[0]) : "";
}

function parseTDString(val) {
  if (!val) return { sistol: "", diastol: "" };
  const m = String(val).match(/(\d{2,3})\s*[\/\\\-]\s*(\d{2,3})/);
  if (m) {
    return { sistol: parseInt(m[1], 10), diastol: parseInt(m[2], 10) };
  }
  return { sistol: "", diastol: "" };
}

/**
 * Parse tanggal fleksibel: Excel serial number, ISO YYYY-MM-DD, DD/MM/YYYY, atau "17 Juli 1990"
 */
function parseFlexibleDate(val) {
  if (val === null || val === undefined || val === "") return "";

  if (typeof val === "number" && val > 1000 && val < 80000) {
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }

  const str = String(val).trim();
  if (!str || str === "-") return "";

  if (/^\d{5}$/.test(str)) {
    const num = parseInt(str, 10);
    if (num > 10000 && num < 70000) {
      const d = new Date(Math.floor(num - 25569) * 86400 * 1000);
      if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    }
  }

  const isoMatch = str.match(/(\d{4})[\-\/](\d{1,2})[\-\/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
  }

  const dmyMatch = str.match(/(\d{1,2})[\-\/\.](\d{1,2})[\-\/\.](\d{4})/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10);
    const year = parseInt(dmyMatch[3], 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  const textMonthMatch = str.toLowerCase().match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
  if (textMonthMatch) {
    const day = parseInt(textMonthMatch[1], 10);
    const month = INDONESIAN_MONTHS[textMonthMatch[2]];
    const year = parseInt(textMonthMatch[3], 10);
    if (month && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  return "";
}

/**
 * Normalisasi header Excel ke key internal
 */
function mapHeaderToField(headerText) {
  const h = String(headerText || "")
    .toLowerCase()
    .replace(/[\(\)\[\]\.\_\-\:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!h) return null;
  if (h === "no" || h === "no." || h === "nomor" || h === "status" || h === "umur" || h === "usia") return null;

  if (h.includes("nik") || h.includes("no ktp") || h.includes("nomor induk") || h === "ktp") return "nik";
  if (h.includes("nama")) return "nama";
  if (h.includes("tgl lahir") || h.includes("tanggal lahir") || h === "ttl" || h.includes("dob") || h === "lahir") return "tanggal_lahir";
  if (h === "jk" || h.includes("jenis kelamin") || h.includes("kelamin") || h === "gender" || h === "l/p") return "jk";
  if (h.includes("alamat") || h.includes("domisili") || h === "desa" || h === "dusun") return "alamat";

  if (h === "tb" || h.startsWith("tb ") || h.includes("tinggi badan") || h === "tinggi") return "tb";
  if (h === "bb" || h.startsWith("bb ") || h.includes("berat badan") || h === "berat") return "bb";
  if (h === "sistol" || h.includes("sistolik") || h === "sys") return "sistol";
  if (h === "diastol" || h.includes("diastolik") || h === "dia") return "diastol";
  if (h === "td" || h.startsWith("td ") || h.includes("tekanan darah") || h.includes("tensi")) return "td";
  if (h === "hb" || h.startsWith("hb ") || h.includes("hemoglobin") || h.includes("haemoglobin")) return "hb";
  if (h === "gds" || h.startsWith("gds ") || h.includes("gula darah") || h.includes("glukosa")) return "gds";

  if (h.includes("ket mata") || h.includes("keterangan mata")) return "ket_mata";
  if (h.includes("mata") || h.includes("visus") || h.includes("kacamata") || h.includes("penglihatan")) return "mata";

  if (h.includes("ket telinga") || h.includes("keterangan telinga")) return "ket_telinga";
  if (h.includes("telinga") || h.includes("serumen") || h.includes("pendengaran")) return "telinga";

  if (h.includes("ket gigi") || h.includes("keterangan gigi")) return "ket_gigi";
  if (h.includes("gigi") || h.includes("karies") || h.includes("mulut")) return "gigi";

  if (h.includes("catatan") || h === "keterangan" || h.includes("ket klinis")) return "catatan_petugas";

  return null;
}

/**
 * Baca file Excel (.xlsx, .xls) atau CSV/TXT menggunakan SheetJS
 */
async function parseSpreadsheetFile(file) {
  if (typeof XLSX === "undefined") {
    throw new Error("Library SheetJS (XLSX) belum termuat. Pastikan koneksi internet aktif atau gunakan format CSV.");
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array", raw: true });
  const firstSheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[firstSheetName];

  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true });
  if (!rows || rows.length === 0) return { rows: [], detectedColumns: [] };

  let headerRowIdx = -1;
  let colMap = {};

  for (let r = 0; r < Math.min(5, rows.length); r++) {
    const candidateMap = {};
    let hits = 0;
    rows[r].forEach((cellVal, cIdx) => {
      const mapped = mapHeaderToField(cellVal);
      if (mapped && !Object.values(candidateMap).includes(mapped)) {
        candidateMap[cIdx] = mapped;
        hits++;
      }
    });
    if (hits >= 1) {
      headerRowIdx = r;
      colMap = candidateMap;
      break;
    }
  }

  const parsedItems = [];
  const startRow = headerRowIdx >= 0 ? headerRowIdx + 1 : 0;

  for (let r = startRow; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every(cell => String(cell || "").trim() === "")) continue;

    let rawObj = {};

    if (headerRowIdx >= 0) {
      Object.entries(colMap).forEach(([cIdx, field]) => {
        const cellVal = row[Number(cIdx)];
        if (field === "nik") {
          rawObj.nik = typeof cellVal === "number" ? String(Math.round(cellVal)) : String(cellVal || "").replace(/\D/g, "");
        } else if (field === "tanggal_lahir") {
          rawObj.tanggal_lahir = parseFlexibleDate(cellVal);
        } else if (field === "tb" || field === "bb" || field === "hb" || field === "gds" || field === "sistol" || field === "diastol") {
          rawObj[field] = parseFlexibleNumber(cellVal);
        } else if (field === "td") {
          const tdParsed = parseTDString(cellVal);
          if (tdParsed.sistol) {
            rawObj.sistol = tdParsed.sistol;
            rawObj.diastol = tdParsed.diastol;
          }
          rawObj.td = String(cellVal || "").trim();
        } else if (field === "jk") {
          const v = String(cellVal || "").trim().toLowerCase();
          if (v.startsWith("l") || v.includes("pria")) rawObj.jk = "Laki-laki";
          else if (v.startsWith("p") || v.includes("wanita")) rawObj.jk = "Perempuan";
        } else {
          rawObj[field] = String(cellVal || "").trim();
        }
      });
    } else {
      row.forEach((cellVal) => {
        const s = typeof cellVal === "number" ? String(Math.round(cellVal)) : String(cellVal || "").trim();
        if (!s) return;
        const digits = s.replace(/\D/g, "");
        if (!rawObj.nik && digits.length === 16) {
          rawObj.nik = digits;
        } else if (!rawObj.tanggal_lahir && parseFlexibleDate(cellVal)) {
          rawObj.tanggal_lahir = parseFlexibleDate(cellVal);
        } else if (!rawObj.td && /^\d{2,3}\s*\/\s*\d{2,3}$/.test(s)) {
          const tdP = parseTDString(s);
          rawObj.sistol = tdP.sistol;
          rawObj.diastol = tdP.diastol;
        } else if (!rawObj.nama && /[a-zA-Z]{2,}/.test(s) && s.length < 60) {
          rawObj.nama = s;
        } else if (!rawObj.alamat && s.length >= 4) {
          rawObj.alamat = s;
        }
      });
    }

    if (rawObj.nik || rawObj.nama) {
      if (!rawObj.nama && rawObj.nik) {
        rawObj.nama = `Pasien NIK ${rawObj.nik.slice(-4)}`;
      }
      const enriched = enrichPatientRecord(rawObj);
      parsedItems.push({ selected: true, ...enriched });
    }
  }

  return {
    rows: parsedItems,
    detectedColumns: Object.values(colMap),
    sheetName: firstSheetName
  };
}

/**
 * Preprocessing gambar pada Canvas (mendukung rotasi 0/90/180/270 dan mode Binarisasi Kontras Tinggi)
 * agar hasil scan foto dari Galeri maupun Kamera membaca Nama & data dengan akurat.
 */
function preprocessImageForOCR(fileOrDataUrl, options = {}) {
  const { rotationDeg = 0, highContrast = false } = options;

  return new Promise((resolve, reject) => {
    const img = new Image();
    let objectUrl = null;

    if (typeof fileOrDataUrl === "string") {
      img.src = fileOrDataUrl;
    } else {
      objectUrl = URL.createObjectURL(fileOrDataUrl);
      img.src = objectUrl;
    }

    img.onload = () => {
      try {
        const minTarget = 1600;
        const maxSide = Math.max(img.width, img.height);
        const scale = maxSide < minTarget ? minTarget / maxSide : (maxSide > 2600 ? 2600 / maxSide : 1);

        const sw = Math.round(img.width * scale);
        const sh = Math.round(img.height * scale);

        const rad = ((rotationDeg % 360) * Math.PI) / 180;
        const isRotated90 = Math.abs(rotationDeg % 180) === 90;

        const canvas = document.createElement("canvas");
        canvas.width = isRotated90 ? sh : sw;
        canvas.height = isRotated90 ? sw : sh;
        const ctx = canvas.getContext("2d");

        ctx.save();
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(rad);
        ctx.drawImage(img, -sw / 2, -sh / 2, sw, sh);
        ctx.restore();

        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;

        // Hitung rata-rata luminansi untuk adaptasi kontras
        let sumGray = 0;
        const totalPixels = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
          sumGray += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        }
        const avgGray = sumGray / Math.max(1, totalPixels);

        const contrast = highContrast ? 1.85 : 1.42;
        const intercept = 128 * (1 - contrast);

        for (let i = 0; i < data.length; i += 4) {
          const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          let adjusted = gray * contrast + intercept;
          if (highContrast) {
            const threshold = Math.max(95, Math.min(165, avgGray * 0.92));
            adjusted = adjusted >= threshold ? 255 : 0;
          } else {
            adjusted = Math.max(0, Math.min(255, adjusted));
          }
          data[i] = adjusted;
          data[i + 1] = adjusted;
          data[i + 2] = adjusted;
        }

        ctx.putImageData(imageData, 0, 0);
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        resolve(canvas.toDataURL("image/png"));
      } catch (e) {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        resolve(typeof fileOrDataUrl === "string" ? fileOrDataUrl : "");
      }
    };

    img.onerror = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      reject(new Error("Gagal memuat file gambar."));
    };
  });
}

function cleanExtractedName(raw) {
  return String(raw || "")
    .replace(/^[:=\-\.\|_\s]+/, "")
    .replace(/[\|_=~<>]+/g, " ")
    .replace(/\s+\d{5,}.*$/, "") // potong jika tertempel nomor panjang di belakang
    .replace(/\s+/g, " ")
    .trim();
}

const NON_NAME_KEYWORDS_RE = /^(provinsi|kabupaten|kota|nik|tempat|tgl|tanggal|lahir|ttl|jenis|kelamin|gol|darah|alamat|rt|rw|kel|desa|kecamatan|agama|status|pekerjaan|kewarganegaraan|berlaku|puskesmas|klinik|posyandu|daftar|absen|kesehatan|pemeriksaan|tekanan|hemoglobin|gula|tinggi|berat|mata|telinga|serumen|gigi|td|hb|gds|tb|bb|imt|laki|perempuan|seumur|hidup|wni)\b/i;

/**
 * Ekstraksi Nama yang tangguh dari hasil OCR foto KTP, Kartu Pasien, maupun Catatan Manual
 */
function extractNameFromOCRText(lines, nikLineIndex = -1) {
  // 1. Cari label Nama (toleran typo OCR umum: Nama, Narna, Namo, N4ma, Pasien, Peserta, An.)
  const labelRe = /^(?:n[a4]m[a4o]|narna|namo|nama\s*lengkap|nama\s*pasien|pasien|peserta|atas\s*nama|a\.?n\.?)\s*[:=\-\.\s]*(.+)$/i;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(labelRe);
    if (m && m[1]) {
      const candidate = cleanExtractedName(m[1]);
      if (candidate.length >= 2 && /[a-zA-Z]{2,}/.test(candidate) && !NON_NAME_KEYWORDS_RE.test(candidate)) {
        return candidate;
      }
    }
    // Jika baris hanya bertuliskan "Nama :" lalu nilainya di baris berikutnya
    if (/^(?:n[a4]m[a4o]|narna|namo|nama\s*lengkap|nama\s*pasien|pasien)\s*[:=\-\.]?$/i.test(lines[i]) && lines[i + 1]) {
      const nextCand = cleanExtractedName(lines[i + 1]);
      if (nextCand.length >= 2 && /[a-zA-Z]{2,}/.test(nextCand) && !NON_NAME_KEYWORDS_RE.test(nextCand)) {
        return nextCand;
      }
    }
  }

  // 2. Heuristik KTP: jika label Nama terpotong/rusak, pada KTP Nama selalu berada 1-2 baris tepat setelah NIK
  if (nikLineIndex >= 0) {
    for (let j = nikLineIndex + 1; j <= Math.min(nikLineIndex + 3, lines.length - 1); j++) {
      const lineClean = cleanExtractedName(lines[j].replace(/^(?:nama|narna|namo)\s*[:=\-]?\s*/i, ""));
      const digitCount = (lineClean.match(/\d/g) || []).length;
      if (
        lineClean.length >= 3 &&
        lineClean.length <= 55 &&
        digitCount === 0 &&
        !NON_NAME_KEYWORDS_RE.test(lineClean) &&
        /^[A-Za-zÀ-ÿ\s'.,]+$/.test(lineClean)
      ) {
        return lineClean;
      }
    }
  }

  // 3. Heuristik gelar / sapaan di catatan manual (Tn., Ny., Nn., Sdr., Bp., Ibu)
  for (const line of lines) {
    const titleMatch = line.match(/^(?:tn|ny|nn|sdr|bp|bpk|ibu|dr)\.?\s+([A-Za-zÀ-ÿ\s'.]{2,45})/i);
    if (titleMatch) {
      const cand = cleanExtractedName(line);
      if (cand.length >= 3) return cand;
    }
  }

  // 4. Heuristik baris nama polos (1-5 kata alfabet tanpa angka dan bukan keyword sistem/KTP/medis)
  for (const line of lines) {
    if (line.includes(":")) continue; // baris berlabel lain
    const cand = cleanExtractedName(line);
    const words = cand.split(/\s+/).filter(Boolean);
    const digitCount = (cand.match(/\d/g) || []).length;
    if (
      words.length >= 1 &&
      words.length <= 5 &&
      cand.length >= 3 &&
      cand.length <= 45 &&
      digitCount === 0 &&
      !NON_NAME_KEYWORDS_RE.test(cand) &&
      /^[A-Za-zÀ-ÿ\s'.]+$/.test(cand) &&
      words.every(w => w.replace(/[^A-Za-zÀ-ÿ]/g, "").length >= 2)
    ) {
      return cand;
    }
  }

  return "";
}

/**
 * Ekstraksi cerdas data pasien tunggal dari teks hasil OCR foto / catatan manual
 */
function parseFreeTextToPatient(rawText) {
  const text = String(rawText || "");
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const result = {};

  // 1. Cari NIK (16 digit, toleran spasi/tanda hubung atau O->0, I/l->1)
  const extract16 = (str) => {
    const cleaned = str.replace(/[Oo]/g, "0").replace(/[Il\|]/g, "1");
    const m = cleaned.match(/(\d[\s\-]?){15}\d/);
    if (!m) return "";
    const d = m[0].replace(/\D/g, "");
    return d.length === 16 ? d : "";
  };

  let nikLineIndex = lines.findIndex(l => /nik|ktp|induk/i.test(l));
  if (nikLineIndex >= 0) {
    result.nik = extract16(lines[nikLineIndex]);
  }
  if (!result.nik) {
    const direct16 = text.match(/\b\d{16}\b/);
    if (direct16) {
      result.nik = direct16[0];
      nikLineIndex = lines.findIndex(l => l.includes(direct16[0]));
    } else {
      for (let i = 0; i < lines.length; i++) {
        const d = extract16(lines[i]);
        if (d) {
          result.nik = d;
          nikLineIndex = i;
          break;
        }
      }
    }
  }

  // 2. Ekstrak Nama (wajib diupayakan maksimal dengan 4 lapis heuristik)
  const detectedName = extractNameFromOCRText(lines, nikLineIndex);
  if (detectedName) {
    result.nama = detectedName;
  }

  // 3. Tanggal Lahir
  const ttlLine = lines.find(l => /(?:tgl|tanggal|tempat).*lahir|ttl/i.test(l));
  if (ttlLine) {
    const d = parseFlexibleDate(ttlLine);
    if (d) result.tanggal_lahir = d;
  }
  if (!result.tanggal_lahir) {
    const anyDate = parseFlexibleDate(text);
    if (anyDate) result.tanggal_lahir = anyDate;
  }

  // 4. Jenis Kelamin
  const jkLine = lines.find(l => /jenis\s*kelamin|kelamin|^jk\b/i.test(l));
  if (jkLine) {
    if (/perempuan|wanita|\bp\b/i.test(jkLine)) result.jk = "Perempuan";
    else if (/laki|pria|\bl\b/i.test(jkLine)) result.jk = "Laki-laki";
  }

  // 5. Alamat (tangkap baris alamat + RT/RW/Desa bila format KTP)
  const alamatIdx = lines.findIndex(l => /^alamat\b/i.test(l) || /alamat\s*[:\-]/i.test(l));
  if (alamatIdx >= 0) {
    let addr = lines[alamatIdx].replace(/.*alamat\s*[:=\-]?\s*/i, "").trim();
    for (let j = alamatIdx + 1; j < Math.min(alamatIdx + 4, lines.length); j++) {
      if (/^(rt|rw|kel|desa|kec|kab)/i.test(lines[j])) {
        addr += (addr ? ", " : "") + lines[j].replace(/^(rt\/rw|kel\/desa|kecamatan)\s*[:\-]?\s*/i, "");
      } else if (/^(agama|status|pekerjaan|td|hb|gds|tb|bb)/i.test(lines[j])) {
        break;
      }
    }
    if (addr) result.alamat = addr;
  }

  // 6. Tekanan Darah (TD)
  const tdMatch = text.match(/(?:\btd\b|tensi|tekanan\s*darah)\s*[:=\-]?\s*(\d{2,3})\s*[\/\\]\s*(\d{2,3})/i)
    || text.match(/\b(9\d|1\d{2}|2\d{2})\s*[\/]\s*(\d{2,3})\b/);
  if (tdMatch) {
    result.sistol = parseInt(tdMatch[1], 10);
    result.diastol = parseInt(tdMatch[2], 10);
    result.td = `${result.sistol}/${result.diastol}`;
  }

  // 7. Hemoglobin (HB)
  const hbMatch = text.match(/(?:\bhb\b|hemoglobin|haemoglobin)\s*[:=\-]?\s*(\d{1,2}(?:[.,]\d{1,2})?)/i);
  if (hbMatch) {
    result.hb = parseFloat(hbMatch[1].replace(",", "."));
  }

  // 8. Gula Darah Sewaktu (GDS)
  const gdsMatch = text.match(/(?:\bgds\b|gula\s*darah(?:\s*sewaktu)?|glukosa)\s*[:=\-]?\s*(\d{2,3}(?:[.,]\d)?)/i);
  if (gdsMatch) {
    result.gds = parseFloat(gdsMatch[1].replace(",", "."));
  }

  // 9. Tinggi Badan (TB)
  const tbMatch = text.match(/(?:\btb\b|tinggi(?:\s*badan)?)\s*[:=\-]?\s*(\d{2,3}(?:[.,]\d)?)/i);
  if (tbMatch) {
    result.tb = parseFloat(tbMatch[1].replace(",", "."));
  }

  // 10. Berat Badan (BB)
  const bbMatch = text.match(/(?:\bbb\b|berat(?:\s*badan)?)\s*[:=\-]?\s*(\d{2,3}(?:[.,]\d)?)/i);
  if (bbMatch) {
    result.bb = parseFloat(bbMatch[1].replace(",", "."));
  }

  // 11. Mata, Telinga, Gigi (mendukung baris terpisah maupun satu baris)
  const mataInline = text.match(/(?:^|\n|\s{2,})mata\s*[:=\-]\s*([^\n]+?)(?=\s{2,}(?:telinga|serumen|gigi)\b|\n|$)/i);
  const mataLine = lines.find(l => /^mata\b/i.test(l));
  const mataVal = mataInline ? mataInline[1].trim() : (mataLine ? mataLine.replace(/^mata\s*[:=\-]?\s*/i, "").trim() : "");
  if (mataVal) {
    result.mata = normalizeExamChoice("mata", mataVal);
    if (mataVal.length > 3) result.ket_mata = mataVal;
  }

  const telingaInline = text.match(/(?:^|\n|\s{2,})(?:telinga|serumen)\s*[:=\-]\s*([^\n]+?)(?=\s{2,}(?:mata|gigi)\b|\n|$)/i);
  const telingaLine = lines.find(l => /^(?:telinga|serumen)\b/i.test(l));
  const telingaVal = telingaInline ? telingaInline[1].trim() : (telingaLine ? telingaLine.replace(/^(?:telinga|serumen)\s*[:=\-]?\s*/i, "").trim() : "");
  if (telingaVal) {
    result.telinga = normalizeExamChoice("telinga", telingaVal);
    if (telingaVal.length > 3) result.ket_telinga = telingaVal;
  }

  const gigiInline = text.match(/(?:^|\n|\s{2,})gigi\s*[:=\-]\s*([^\n]+?)(?=\s{2,}(?:mata|telinga|serumen)\b|\n|$)/i);
  const gigiLine = lines.find(l => /^gigi\b/i.test(l));
  const gigiVal = gigiInline ? gigiInline[1].trim() : (gigiLine ? gigiLine.replace(/^gigi\s*[:=\-]?\s*/i, "").trim() : "");
  if (gigiVal) {
    result.gigi = normalizeExamChoice("gigi", gigiVal);
    if (gigiVal.length > 3) result.ket_gigi = gigiVal;
  }

  // Auto-decode dari NIK jika tgl lahir / jk belum terisi
  if (result.nik) {
    const nikInfo = parseNIK(result.nik);
    if (nikInfo.valid) {
      if (!result.tanggal_lahir) result.tanggal_lahir = nikInfo.tanggal_lahir;
      if (!result.jk) result.jk = nikInfo.jk;
      result.provinsi = nikInfo.province;
    }
  }

  return result;
}

/**
 * Ekstraksi daftar banyak pasien dari teks foto tabel absen atau paste daftar NIK/manual
 */
function parseFreeTextToBatch(rawText) {
  const lines = String(rawText || "").split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 2);
  const items = [];

  lines.forEach(line => {
    if (/^(no|nik|nama|tanggal|alamat|daftar|absen|puskesmas|tanda\s*tangan|paraf)\b/i.test(line)) return;

    let cleaned = line.replace(/^\d+[\.\)\-\s]+/, "").trim();
    let rawObj = {};

    const nikMatch = cleaned.match(/\b\d{16}\b/);
    if (nikMatch) {
      rawObj.nik = nikMatch[0];
      cleaned = cleaned.replace(nikMatch[0], " | ").trim();
    }

    const tdMatch = cleaned.match(/\b(9\d|1\d{2}|2\d{2})\s*\/\s*(\d{2,3})\b/);
    if (tdMatch) {
      rawObj.sistol = parseInt(tdMatch[1], 10);
      rawObj.diastol = parseInt(tdMatch[2], 10);
      cleaned = cleaned.replace(tdMatch[0], " | ").trim();
    }

    const dateMatch = cleaned.match(/(\d{1,2}[\-\/]\d{1,2}[\-\/]\d{4}|\d{4}[\-\/]\d{1,2}[\-\/]\d{1,2})/);
    if (dateMatch) {
      const parsedDate = parseFlexibleDate(dateMatch[1]);
      if (parsedDate) rawObj.tanggal_lahir = parsedDate;
      cleaned = cleaned.replace(dateMatch[1], " | ").trim();
    }

    const parts = cleaned.split(/\||,|;|\t| {2,}/).map(s => cleanExtractedName(s)).filter(Boolean);
    if (parts.length >= 1) {
      rawObj.nama = parts[0];
      if (parts[1]) rawObj.alamat = parts[1];
    }

    if (rawObj.nik || (rawObj.nama && rawObj.nama.length >= 2 && /[a-zA-Z]{2,}/.test(rawObj.nama))) {
      if (!rawObj.nama && rawObj.nik) {
        rawObj.nama = `Pasien NIK ${rawObj.nik.slice(-4)}`;
      }
      const enriched = enrichPatientRecord(rawObj);
      items.push({ selected: true, ...enriched });
    }
  });

  return items;
}

/**
 * Ekspor Data Pasien ke file Excel (.xlsx) asli dengan SheetJS
 */
function exportPatientsToXLSX(records, locationName) {
  if (typeof XLSX === "undefined") {
    exportPatientsToCSV(records, locationName);
    return false;
  }

  const headers = [
    "No", "NIK", "Nama Lengkap", "Jenis Kelamin", "Tanggal Lahir", "Umur (Thn)", "Alamat",
    "Status", "Tanggal Periksa",
    "TB (cm)", "BB (kg)", "IMT", "Kategori IMT", "Keterangan IMT",
    "Tekanan Darah (TD)", "Kategori TD", "Keterangan TD",
    "GDS (mg/dL)", "Kategori GDS", "Keterangan GDS",
    "HB (g/dL)", "Kategori HB", "Keterangan HB",
    "Pemeriksaan Mata", "Keterangan Mata",
    "Pemeriksaan Telinga", "Keterangan Telinga",
    "Pemeriksaan Gigi", "Keterangan Gigi",
    "Ringkasan & Catatan Petugas"
  ];

  const aoa = [headers];
  records.forEach((r, idx) => {
    const rec = enrichPatientRecord(r);
    aoa.push([
      idx + 1,
      rec.nik || "-",
      rec.nama,
      rec.jk,
      rec.tanggal_lahir,
      rec.umur,
      rec.alamat,
      rec.status,
      rec.tanggal_periksa,
      rec.tb,
      rec.bb,
      rec.imt,
      rec.kategori_imt,
      rec.ket_imt,
      rec.td || "-",
      rec.kategori_td,
      rec.ket_td,
      rec.gds,
      rec.kategori_gds,
      rec.ket_gds,
      rec.hb,
      rec.kategori_hb,
      rec.ket_hb,
      rec.mata,
      rec.ket_mata,
      rec.telinga,
      rec.ket_telinga,
      rec.gigi,
      rec.ket_gigi,
      rec.catatan_petugas ? `${rec.ket_keseluruhan} | Catatan: ${rec.catatan_petugas}` : rec.ket_keseluruhan
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  for (let rowIdx = 1; rowIdx < aoa.length; rowIdx++) {
    const cellRef = XLSX.utils.encode_cell({ r: rowIdx, c: 1 });
    if (ws[cellRef]) {
      ws[cellRef].t = "s";
      ws[cellRef].z = "@";
    }
  }

  ws["!cols"] = [
    { wch: 5 }, { wch: 19 }, { wch: 24 }, { wch: 13 }, { wch: 14 }, { wch: 11 }, { wch: 30 },
    { wch: 16 }, { wch: 14 },
    { wch: 9 }, { wch: 9 }, { wch: 8 }, { wch: 15 }, { wch: 34 },
    { wch: 16 }, { wch: 18 }, { wch: 34 },
    { wch: 12 }, { wch: 18 }, { wch: 34 },
    { wch: 10 }, { wch: 16 }, { wch: 34 },
    { wch: 24 }, { wch: 32 },
    { wch: 24 }, { wch: 32 },
    { wch: 24 }, { wch: 32 },
    { wch: 42 }
  ];

  const examined = records.filter(r => r.status === "Sudah Diperiksa");
  const summaryAOA = [
    ["LAPORAN RINGKASAN KESEHATAN KITA", ""],
    ["Lokasi / Faskes", locationName || "Puskesmas"],
    ["Tanggal Ekspor", new Date().toLocaleString("id-ID")],
    ["Total Pasien Terdaftar", records.length],
    ["Sudah Diperiksa", examined.length],
    ["Belum Diperiksa (Antrean)", records.length - examined.length],
    ["", ""],
    ["INDIKATOR RISIKO", "JUMLAH PASIEN"],
    ["TD Tinggi (Hipertensi)", examined.filter(r => r.kategori_td && r.kategori_td.includes("Tinggi")).length],
    ["GDS Tinggi (≥200 mg/dL)", examined.filter(r => r.kategori_gds && r.kategori_gds.includes("Tinggi")).length],
    ["Anemia (HB < Normal)", examined.filter(r => r.kategori_hb && r.kategori_hb.includes("Anemia")).length],
    ["IMT Gemuk / Obesitas", examined.filter(r => r.kategori_imt === "Gemuk" || r.kategori_imt === "Obesitas").length],
    ["IMT Kurus", examined.filter(r => r.kategori_imt && r.kategori_imt.includes("Kurus")).length],
    ["Menggunakan Kacamata / Gangguan Mata", examined.filter(r => r.mata && r.mata !== "Normal (Tidak Berkacamata)").length],
    ["Serumen / Gangguan Telinga", examined.filter(r => r.telinga && r.telinga !== "Bersih / Normal").length],
    ["Masalah Gigi (Karies/Karang)", examined.filter(r => r.gigi && r.gigi !== "Sehat / Tidak Bermasalah").length]
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryAOA);
  wsSummary["!cols"] = [{ wch: 38 }, { wch: 24 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Data Pasien");
  XLSX.utils.book_append_sheet(wb, wsSummary, "Ringkasan");

  const safeLoc = (locationName || "Puskesmas").replace(/[^a-zA-Z0-9]/g, "_");
  const filename = `Laporan_Kesehatan_Kita_${safeLoc}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

/**
 * Ekspor CSV (UTF-8 BOM + NIK aman di Excel)
 */
function exportPatientsToCSV(records, locationName) {
  const headers = [
    "NIK", "Nama Lengkap", "Jenis Kelamin", "Tanggal Lahir", "Umur", "Alamat", "Status",
    "TB (cm)", "BB (kg)", "IMT", "Kategori IMT", "Keterangan IMT",
    "TD", "Kategori TD", "Keterangan TD",
    "GDS", "Kategori GDS", "Keterangan GDS",
    "HB", "Kategori HB", "Keterangan HB",
    "Mata", "Keterangan Mata",
    "Telinga", "Keterangan Telinga",
    "Gigi", "Keterangan Gigi",
    "Catatan Keseluruhan"
  ];

  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

  const rows = records.map(r => {
    const rec = enrichPatientRecord(r);
    return [
      esc(rec.nik ? `'${rec.nik}` : "-"),
      esc(rec.nama),
      esc(rec.jk),
      esc(rec.tanggal_lahir),
      esc(rec.umur),
      esc(rec.alamat),
      esc(rec.status),
      esc(rec.tb),
      esc(rec.bb),
      esc(rec.imt),
      esc(rec.kategori_imt),
      esc(rec.ket_imt),
      esc(rec.td || "-"),
      esc(rec.kategori_td),
      esc(rec.ket_td),
      esc(rec.gds),
      esc(rec.kategori_gds),
      esc(rec.ket_gds),
      esc(rec.hb),
      esc(rec.kategori_hb),
      esc(rec.ket_hb),
      esc(rec.mata),
      esc(rec.ket_mata),
      esc(rec.telinga),
      esc(rec.ket_telinga),
      esc(rec.gigi),
      esc(rec.ket_gigi),
      esc(rec.catatan_petugas || rec.ket_keseluruhan)
    ].join(",");
  });

  const csvContent = "\uFEFF" + [headers.map(esc).join(","), ...rows].join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const safeLoc = (locationName || "Puskesmas").replace(/[^a-zA-Z0-9]/g, "_");
  const a = document.createElement("a");
  a.href = url;
  a.download = `Laporan_Kesehatan_Kita_${safeLoc}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Unduh Template Excel siap pakai untuk petugas Puskesmas
 */
function downloadExcelTemplate() {
  if (typeof XLSX === "undefined") {
    alert("Library Excel belum termuat.");
    return;
  }
  const templateAOA = [
    ["NIK", "Nama Lengkap", "Tanggal Lahir", "Jenis Kelamin", "Alamat", "TB", "BB", "TD", "GDS", "HB", "Mata", "Telinga", "Gigi", "Catatan"],
    ["3404015707900001", "Rina Kusuma Wardani", "1990-07-17", "Perempuan", "Jl. Magelang Km 8, Sleman", 160, 56, "115/75", 108, 12.8, "Normal", "Bersih", "Sehat", "Kontrol rutin"],
    ["3404021405780002", "Budi Santoso", "1978-05-14", "Laki-laki", "Jl. Kaliurang Km 10, Sleman", 168, 76, "148/94", 215, 13.5, "Menggunakan kacamata", "Serumen", "Karies", "Perlu edukasi diet rendah garam & gula"],
    ["3404032509950003", "Nurul Hidayah", "", "", "Dusun Pokoh, Wedomartani", "", "", "", "", "", "", "", "", "Belum diperiksa (dari absen)"]
  ];
  const ws = XLSX.utils.aoa_to_sheet(templateAOA);
  for (let r = 1; r < templateAOA.length; r++) {
    const ref = XLSX.utils.encode_cell({ r, c: 0 });
    if (ws[ref]) { ws[ref].t = "s"; ws[ref].z = "@"; }
  }
  ws["!cols"] = [
    { wch: 19 }, { wch: 24 }, { wch: 14 }, { wch: 14 }, { wch: 28 },
    { wch: 8 }, { wch: 8 }, { wch: 10 }, { wch: 8 }, { wch: 8 },
    { wch: 22 }, { wch: 14 }, { wch: 14 }, { wch: 30 }
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Template Pasien");
  XLSX.writeFile(wb, "Template_Upload_Kesehatan_Kita.xlsx");
}
