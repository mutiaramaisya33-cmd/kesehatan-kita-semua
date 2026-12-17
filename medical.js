/* Kesehatan Kita — Medical Logic, NIK Decoder & Clinical Keterangan Engine */

const NIK_PROVINCES = {
  "11": "Aceh",
  "12": "Sumatera Utara",
  "13": "Sumatera Barat",
  "14": "Riau",
  "15": "Jambi",
  "16": "Sumatera Selatan",
  "17": "Bengkulu",
  "18": "Lampung",
  "19": "Kep. Bangka Belitung",
  "21": "Kepulauan Riau",
  "31": "DKI Jakarta",
  "32": "Jawa Barat",
  "33": "Jawa Tengah",
  "34": "DI Yogyakarta",
  "35": "Jawa Timur",
  "36": "Banten",
  "51": "Bali",
  "52": "Nusa Tenggara Barat",
  "53": "Nusa Tenggara Timur",
  "61": "Kalimantan Barat",
  "62": "Kalimantan Tengah",
  "63": "Kalimantan Selatan",
  "64": "Kalimantan Timur",
  "65": "Kalimantan Utara",
  "71": "Sulawesi Utara",
  "72": "Sulawesi Tengah",
  "73": "Sulawesi Selatan",
  "74": "Sulawesi Tenggara",
  "75": "Gorontalo",
  "76": "Sulawesi Barat",
  "81": "Maluku",
  "82": "Maluku Utara",
  "91": "Papua Barat",
  "92": "Papua",
  "93": "Papua Selatan",
  "94": "Papua Tengah",
  "95": "Papua Pegunungan",
  "96": "Papua Barat Daya"
};

/**
 * Decode 16-digit Indonesian NIK into birth date, gender, age, and province.
 * Format: PPKKCC DDMMYY XXXX (DD > 40 indicates Female).
 */
function parseNIK(rawNik) {
  const digits = String(rawNik || "").replace(/\D/g, "");
  if (digits.length !== 16) {
    return {
      valid: false,
      nik: digits,
      reason: digits.length === 0 ? "Kosong" : `Harus 16 digit (saat ini ${digits.length} digit)`
    };
  }

  const provCode = digits.slice(0, 2);
  const province = NIK_PROVINCES[provCode] || "Wilayah Indonesia";

  let day = parseInt(digits.slice(6, 8), 10);
  const month = parseInt(digits.slice(8, 10), 10);
  const yy = parseInt(digits.slice(10, 12), 10);

  let jk = "Laki-laki";
  if (day > 40) {
    jk = "Perempuan";
    day -= 40;
  }

  const currentYear = new Date().getFullYear();
  const fullYear = (2000 + yy <= currentYear) ? 2000 + yy : 1900 + yy;

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return {
      valid: false,
      nik: digits,
      reason: "Kode tanggal lahir pada digit 7-12 NIK tidak valid"
    };
  }

  const testDate = new Date(fullYear, month - 1, day);
  if (
    testDate.getFullYear() !== fullYear ||
    testDate.getMonth() !== month - 1 ||
    testDate.getDate() !== day
  ) {
    return {
      valid: false,
      nik: digits,
      reason: "Kombinasi tanggal/bulan pada NIK tidak valid"
    };
  }

  const isoDate = `${fullYear}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const age = calculateAge(isoDate);

  return {
    valid: true,
    nik: digits,
    provCode,
    province,
    jk,
    tanggal_lahir: isoDate,
    umur: age
  };
}

function calculateAge(isoDate) {
  if (!isoDate || isoDate === "-") return null;
  const birth = new Date(isoDate);
  if (isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age >= 0 ? age : null;
}

/**
 * Klasifikasi TB, BB, dan IMT (Kemenkes RI)
 */
function classifyIMT(tbVal, bbVal) {
  const tb = parseFloat(tbVal);
  const bb = parseFloat(bbVal);

  if (!(tb > 0 && bb > 0)) {
    return {
      imt: null,
      category: "-",
      badgeTone: "neutral",
      keterangan: "Masukkan Tinggi Badan (cm) dan Berat Badan (kg) untuk menghitung IMT.",
      isRisk: false
    };
  }

  const m = tb / 100;
  const imt = parseFloat((bb / (m * m)).toFixed(1));

  if (imt < 17.0) {
    return {
      imt,
      category: "Kurus Berat",
      badgeTone: "danger",
      keterangan: "Kekurangan berat badan tingkat berat (<17.0). Perlu evaluasi gizi & asupan kalori.",
      isRisk: true
    };
  }
  if (imt < 18.5) {
    return {
      imt,
      category: "Kurus Ringan",
      badgeTone: "warning",
      keterangan: "Kekurangan berat badan ringan (17.0–18.4). Anjurkan peningkatan gizi seimbang.",
      isRisk: true
    };
  }
  if (imt <= 25.0) {
    return {
      imt,
      category: "Normal",
      badgeTone: "success",
      keterangan: "Indeks Massa Tubuh ideal (18.5–25.0). Pertahankan pola makan & aktivitas fisik.",
      isRisk: false
    };
  }
  if (imt <= 27.0) {
    return {
      imt,
      category: "Gemuk",
      badgeTone: "warning",
      keterangan: "Kelebihan berat badan ringan (25.1–27.0). Kurangi gula/lemak dan perbanyak olahraga.",
      isRisk: true
    };
  }
  return {
    imt,
    category: "Obesitas",
    badgeTone: "danger",
    keterangan: "Kelebihan berat badan tingkat berat (>27.0). Risiko PTM meningkat, perlu intervensi diet.",
    isRisk: true
  };
}

/**
 * Klasifikasi Tekanan Darah (TD) - Sistol / Diastol (mmHg)
 */
function classifyTD(sistolVal, diastolVal) {
  const sis = parseInt(sistolVal, 10);
  const dia = parseInt(diastolVal, 10);

  if (!(sis > 0 && dia > 0)) {
    return {
      td: "",
      category: "-",
      badgeTone: "neutral",
      keterangan: "Isi nilai Sistol dan Diastol (mmHg) untuk menilai status tekanan darah.",
      isRisk: false
    };
  }

  const tdStr = `${sis}/${dia}`;

  if (sis < 90 || dia < 60) {
    return {
      td: tdStr,
      category: "Hipotensi / Rendah",
      badgeTone: "warning",
      keterangan: "Tekanan darah rendah (<90/60 mmHg). Pantau keluhan pusing, lemas, dan kecukupan cairan.",
      isRisk: true
    };
  }
  if (sis >= 140 || dia >= 90) {
    return {
      td: tdStr,
      category: "Tinggi (Hipertensi)",
      badgeTone: "danger",
      keterangan: "Tekanan darah tinggi (≥140/90 mmHg). Batasi garam, kelola stres, dan konsultasi dokter.",
      isRisk: true
    };
  }
  if ((sis >= 121 && sis <= 139) || (dia >= 81 && dia <= 89)) {
    return {
      td: tdStr,
      category: "Pra-Hipertensi",
      badgeTone: "warning",
      keterangan: "Tekanan darah batas atas / Pra-Hipertensi (121–139 / 81–89 mmHg). Kontrol berkala.",
      isRisk: false
    };
  }
  return {
    td: tdStr,
    category: "Normal",
    badgeTone: "success",
    keterangan: "Tekanan darah dalam batas normal (90–120 / 60–80 mmHg).",
    isRisk: false
  };
}

/**
 * Klasifikasi Hemoglobin (HB) - g/dL
 */
function classifyHB(hbVal, jk) {
  const hb = parseFloat(hbVal);
  if (!(hb > 0)) {
    return {
      category: "-",
      badgeTone: "neutral",
      keterangan: "Isi kadar HB (g/dL) untuk mendeteksi risiko anemia.",
      isRisk: false
    };
  }

  const normalMin = jk === "Laki-laki" ? 13.0 : 12.0;

  if (hb < 8.0) {
    return {
      category: "Anemia Berat",
      badgeTone: "danger",
      keterangan: "Kadar HB sangat rendah (<8.0 g/dL). Segera rujuk ke fasilitas kesehatan lanjutan.",
      isRisk: true
    };
  }
  if (hb < 10.0) {
    return {
      category: "Anemia Sedang",
      badgeTone: "danger",
      keterangan: "Anemia sedang (8.0–9.9 g/dL). Perlu terapi zat besi & evaluasi klinis dokter.",
      isRisk: true
    };
  }
  if (hb < normalMin) {
    return {
      category: "Anemia Ringan",
      badgeTone: "warning",
      keterangan: `Anemia ringan (10.0–${(normalMin - 0.1).toFixed(1)} g/dL). Anjurkan makanan tinggi zat besi / Tablet Tambah Darah.`,
      isRisk: true
    };
  }
  return {
    category: "Normal",
    badgeTone: "success",
    keterangan: `Kadar Hemoglobin normal (≥${normalMin.toFixed(1)} g/dL). Tidak ada tanda anemia.`,
    isRisk: false
  };
}

/**
 * Klasifikasi Gula Darah Sewaktu (GDS) - mg/dL
 */
function classifyGDS(gdsVal) {
  const gds = parseFloat(gdsVal);
  if (!(gds > 0)) {
    return {
      category: "-",
      badgeTone: "neutral",
      keterangan: "Isi nilai GDS (mg/dL) untuk skrining kadar glukosa darah.",
      isRisk: false
    };
  }

  if (gds < 70) {
    return {
      category: "Rendah (Hipoglikemia)",
      badgeTone: "warning",
      keterangan: "Gula darah rendah (<70 mg/dL). Waspadai gemetar/lemas, berikan asupan glukosa.",
      isRisk: true
    };
  }
  if (gds >= 200) {
    return {
      category: "Tinggi (Hiperglikemia)",
      badgeTone: "danger",
      keterangan: "Gula darah tinggi (≥200 mg/dL). Indikasi risiko Diabetes Melitus — sarankan cek GDP & konsultasi.",
      isRisk: true
    };
  }
  if (gds >= 140) {
    return {
      category: "Normal (Waspada)",
      badgeTone: "info",
      keterangan: "Masih dalam batas sewaktu normal (<200 mg/dL), pantau pola konsumsi gula.",
      isRisk: false
    };
  }
  return {
    category: "Normal",
    badgeTone: "success",
    keterangan: "Kadar Gula Darah Sewaktu normal (70–199 mg/dL).",
    isRisk: false
  };
}

/**
 * Keterangan default untuk pemeriksaan Mata, Telinga, dan Gigi
 */
function getDefaultExamKeterangan(part, status) {
  const map = {
    mata: {
      "Normal (Tidak Berkacamata)": "Visus dan kondisi luar mata tampak normal tanpa alat bantu.",
      "Menggunakan Kacamata": "Pasien menggunakan kacamata koreksi; anjurkan kontrol refraksi berkala.",
      "Gangguan Penglihatan / Kabur": "Ditemukan keluhan penglihatan buram/menurun; disarankan tes visus & rujukan poli mata.",
      "Keluhan Mata Lainnya": "Terdapat keluhan iritasi/kemerahan/lainnya pada mata; perlu pemeriksaan lanjut."
    },
    telinga: {
      "Bersih / Normal": "Liang telinga bersih, tidak ada serumen berlebih atau keluhan pendengaran.",
      "Serumen (Kotoran Telinga)": "Terdapat penumpukan serumen; perlu pembersihan telinga atau tetes pelunak serumen.",
      "Infeksi / Gangguan Dengar": "Ditemukan tanda infeksi atau penurunan fungsi dengar; rujuk pemeriksaan THT."
    },
    gigi: {
      "Sehat / Tidak Bermasalah": "Gigi dan gusi dalam kondisi baik, tidak ada keluhan karies aktif.",
      "Karies / Gigi Berlubang": "Ditemukan karies atau gigi berlubang; anjurkan perawatan tambal/poli gigi.",
      "Karang Gigi / Masalah Gusi": "Terdapat plak/karang gigi atau radang gusi; disarankan scaling di poli gigi.",
      "Masalah Gigi Lainnya": "Ada keluhan gigi goyang/sakit/impaksi; jadwalkan pemeriksaan dokter gigi."
    }
  };
  return (map[part] && map[part][status]) || "-";
}

function normalizeExamChoice(part, rawVal) {
  const v = String(rawVal || "").trim().toLowerCase();
  if (!v || v === "-") {
    if (part === "mata") return "Normal (Tidak Berkacamata)";
    if (part === "telinga") return "Bersih / Normal";
    return "Sehat / Tidak Bermasalah";
  }

  if (part === "mata") {
    if (
      v.includes("tidak menggunakan") ||
      v.includes("tidak berkacamata") ||
      v.includes("tanpa kacamata") ||
      v.includes("tidak pakai kacamata") ||
      v === "normal" ||
      v === "tidak"
    ) return "Normal (Tidak Berkacamata)";
    if (v.includes("kacamata") || v === "ya") return "Menggunakan Kacamata";
    if (v.includes("kabur") || v.includes("gangguan") || v.includes("rabun") || v.includes("minus")) return "Gangguan Penglihatan / Kabur";
    return "Keluhan Mata Lainnya";
  }

  if (part === "telinga") {
    if (v === "tidak" || v.includes("bersih") || v.includes("normal")) return "Bersih / Normal";
    if (v.includes("serumen") || v === "ya" || v.includes("kotor")) return "Serumen (Kotoran Telinga)";
    return "Infeksi / Gangguan Dengar";
  }

  if (part === "gigi") {
    if (v === "tidak" || v.includes("sehat") || v.includes("normal")) return "Sehat / Tidak Bermasalah";
    if (v.includes("karies") || v.includes("lubang") || v === "ya") return "Karies / Gigi Berlubang";
    if (v.includes("karang") || v.includes("gusi")) return "Karang Gigi / Masalah Gusi";
    return "Masalah Gigi Lainnya";
  }
  return rawVal;
}

/**
 * Susun ringkasan klinis menyeluruh untuk satu pasien
 */
function buildOverallClinicalNote(rec) {
  const findings = [];
  if (rec.kategori_td && rec.kategori_td !== "-" && rec.kategori_td !== "Normal") {
    findings.push(`TD: ${rec.kategori_td} (${rec.td})`);
  }
  if (rec.kategori_hb && rec.kategori_hb !== "-" && rec.kategori_hb !== "Normal") {
    findings.push(`HB: ${rec.kategori_hb} (${rec.hb} g/dL)`);
  }
  if (rec.kategori_gds && rec.kategori_gds !== "-" && !rec.kategori_gds.startsWith("Normal")) {
    findings.push(`GDS: ${rec.kategori_gds} (${rec.gds} mg/dL)`);
  }
  if (rec.kategori_imt && rec.kategori_imt !== "-" && rec.kategori_imt !== "Normal") {
    findings.push(`IMT: ${rec.kategori_imt} (${rec.imt})`);
  }
  if (rec.mata && rec.mata !== "Normal (Tidak Berkacamata)") {
    findings.push(`Mata: ${rec.mata}`);
  }
  if (rec.telinga && rec.telinga !== "Bersih / Normal") {
    findings.push(`Telinga: ${rec.telinga}`);
  }
  if (rec.gigi && rec.gigi !== "Sehat / Tidak Bermasalah") {
    findings.push(`Gigi: ${rec.gigi}`);
  }

  if (findings.length === 0) {
    return "Seluruh parameter pemeriksaan yang terisi berada dalam kondisi baik / normal.";
  }
  return `Temuan perlu perhatian: ${findings.join(" • ")}.`;
}

/**
 * Pastikan objek pasien selalu lengkap dengan hasil klasifikasi & keterangan
 */
function enrichPatientRecord(raw) {
  const nikInfo = parseNIK(raw.nik);
  const nikClean = nikInfo.nik || String(raw.nik || "").replace(/\D/g, "");

  let tglLahir = raw.tanggal_lahir && raw.tanggal_lahir !== "-" ? raw.tanggal_lahir : "";
  if (!tglLahir && nikInfo.valid) tglLahir = nikInfo.tanggal_lahir;

  let jk = raw.jk && raw.jk !== "-" ? raw.jk : "";
  if (!jk && nikInfo.valid) jk = nikInfo.jk;

  const umur = calculateAge(tglLahir);

  const tb = raw.tb !== "" && raw.tb != null ? parseFloat(raw.tb) : "";
  const bb = raw.bb !== "" && raw.bb != null ? parseFloat(raw.bb) : "";
  const imtRes = classifyIMT(tb, bb);

  let sistol = raw.sistol;
  let diastol = raw.diastol;
  if ((!sistol || !diastol) && raw.td && String(raw.td).includes("/")) {
    const parts = String(raw.td).split("/");
    sistol = parseInt(parts[0], 10);
    diastol = parseInt(parts[1], 10);
  }
  const tdRes = classifyTD(sistol, diastol);

  const gds = raw.gds !== "" && raw.gds != null ? parseFloat(raw.gds) : "";
  const gdsRes = classifyGDS(gds);

  const hb = raw.hb !== "" && raw.hb != null ? parseFloat(raw.hb) : "";
  const hbRes = classifyHB(hb, jk);

  const mata = normalizeExamChoice("mata", raw.mata);
  const telinga = normalizeExamChoice("telinga", raw.telinga || raw.serumen);
  const gigi = normalizeExamChoice("gigi", raw.gigi);

  const hasMedicalData = Boolean(
    (tb && bb) || tdRes.td || gds || hb || raw.status === "Sudah Diperiksa"
  );

  const enriched = {
    id: raw.id || Date.now() + Math.floor(Math.random() * 1000),
    nik: nikClean,
    nik_valid: nikInfo.valid,
    provinsi: nikInfo.valid ? nikInfo.province : (raw.provinsi || ""),
    nama: String(raw.nama || "").trim() || "Tanpa Nama",
    tanggal_lahir: tglLahir || "-",
    umur: umur != null ? umur : "-",
    jk: jk || "-",
    alamat: String(raw.alamat || "").trim() || "-",
    tanggal_periksa: raw.tanggal_periksa || new Date().toISOString().slice(0, 10),
    status: hasMedicalData ? "Sudah Diperiksa" : "Belum Diperiksa",

    tb: tb || "",
    bb: bb || "",
    imt: imtRes.imt != null ? imtRes.imt : "",
    kategori_imt: imtRes.category,
    ket_imt: imtRes.keterangan,

    sistol: sistol || "",
    diastol: diastol || "",
    td: tdRes.td || "",
    kategori_td: tdRes.category,
    ket_td: tdRes.keterangan,

    gds: gds || "",
    kategori_gds: gdsRes.category,
    ket_gds: gdsRes.keterangan,

    hb: hb || "",
    kategori_hb: hbRes.category,
    ket_hb: hbRes.keterangan,

    mata,
    ket_mata: raw.ket_mata || getDefaultExamKeterangan("mata", mata),
    telinga,
    ket_telinga: raw.ket_telinga || getDefaultExamKeterangan("telinga", telinga),
    gigi,
    ket_gigi: raw.ket_gigi || getDefaultExamKeterangan("gigi", gigi),

    catatan_petugas: raw.catatan_petugas || ""
  };

  enriched.ket_keseluruhan = enriched.status === "Sudah Diperiksa"
    ? buildOverallClinicalNote(enriched)
    : "Pasien terdaftar dari antrean/absen. Menunggu pengisian hasil pemeriksaan.";

  enriched.has_risk = Boolean(
    imtRes.isRisk || tdRes.isRisk || gdsRes.isRisk || hbRes.isRisk ||
    (mata !== "Normal (Tidak Berkacamata)") ||
    (telinga !== "Bersih / Normal") ||
    (gigi !== "Sehat / Tidak Bermasalah")
  );

  return enriched;
}

const MEDICAL_GUIDE_ITEMS = [
  {
    code: "TD",
    title: "Tekanan Darah (TD)",
    unit: "mmHg (Sistol / Diastol)",
    color: "rose",
    ranges: [
      { label: "Hipotensi / Rendah", val: "< 90 / 60 mmHg", desc: "Pantau pusing, lemas, dan kecukupan cairan." },
      { label: "Normal", val: "90–120 / 60–80 mmHg", desc: "Tekanan darah optimal dan stabil." },
      { label: "Pra-Hipertensi", val: "121–139 / 81–89 mmHg", desc: "Waspada; kurangi garam & pantau berkala." },
      { label: "Tinggi (Hipertensi)", val: "≥ 140 / 90 mmHg", desc: "Perlu edukasi gaya hidup & evaluasi dokter." }
    ]
  },
  {
    code: "HB",
    title: "Hemoglobin (HB)",
    unit: "g/dL",
    color: "purple",
    ranges: [
      { label: "Normal", val: "≥ 12.0 (P) / ≥ 13.0 (L)", desc: "Kadar oksigen darah cukup, bebas anemia." },
      { label: "Anemia Ringan", val: "10.0 – 11.9 g/dL", desc: "Anjurkan makanan kaya zat besi & TTD." },
      { label: "Anemia Sedang", val: "8.0 – 9.9 g/dL", desc: "Perlu suplementasi zat besi & kontrol klinis." },
      { label: "Anemia Berat", val: "< 8.0 g/dL", desc: "Kondisi berat, segera rujuk faskes lanjutan." }
    ]
  },
  {
    code: "GDS",
    title: "Gula Darah Sewaktu (GDS)",
    unit: "mg/dL",
    color: "amber",
    ranges: [
      { label: "Hipoglikemia (Rendah)", val: "< 70 mg/dL", desc: "Waspada keringat dingin/gemetar; beri asupan manis." },
      { label: "Normal", val: "70 – 199 mg/dL", desc: "Kadar glukosa sewaktu dalam batas normal." },
      { label: "Tinggi (Hiperglikemia)", val: "≥ 200 mg/dL", desc: "Curiga Diabetes Melitus; sarankan cek GDP & dokter." }
    ]
  },
  {
    code: "TB/BB/IMT",
    title: "Tinggi, Berat Badan & IMT",
    unit: "kg/m² = BB(kg) / TB(m)²",
    color: "blue",
    ranges: [
      { label: "Kurus Berat / Ringan", val: "< 18.5 kg/m²", desc: "Berat badan kurang; tingkatkan nutrisi & protein." },
      { label: "Normal (Ideal)", val: "18.5 – 25.0 kg/m²", desc: "Proporsi berat dan tinggi badan ideal." },
      { label: "Gemuk", val: "25.1 – 27.0 kg/m²", desc: "Kelebihan berat ringan; atur porsi & olahraga." },
      { label: "Obesitas", val: "> 27.0 kg/m²", desc: "Risiko penyakit metabolik tinggi; perlu program diet." }
    ]
  },
  {
    code: "FISIK",
    title: "Pemeriksaan Mata, Telinga & Gigi",
    unit: "Pemeriksaan Fisik & Keterangan",
    color: "emerald",
    ranges: [
      { label: "Mata", val: "Normal / Kacamata / Kabur", desc: "Catat penggunaan kacamata, penurunan visus, atau keluhan mata." },
      { label: "Telinga", val: "Bersih / Serumen / Infeksi", desc: "Deteksi penumpukan serumen atau gangguan pendengaran." },
      { label: "Gigi", val: "Sehat / Karies / Karang Gigi", desc: "Skrining gigi berlubang, karang gigi, dan kesehatan gusi." }
    ]
  }
];
