const SUPABASE_URL = "https://mnazsfktwborbbjvmpwu.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_bzXyXcyOcJ2jGESFSXF0tg_EDb681iy";
const BUCKET_NAME = "selfie_attendance";

const FALLBACK_OFFICES = {
  RSCC: { office_code: "RSCC", office_name: "Cakra Sania Sejahtera - RSCC" },
  RSE: { office_code: "RSE", office_name: "Cakra Sania Sejahtera - RS Santa Elisabeth" },
};

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let officesById = new Map();
let officeIdByCode = new Map();
let employeesById = new Map();
let fetchedRows = [];
let currentRows = [];

const el = {
  loginCard: document.getElementById("loginCard"),
  dashboardCard: document.getElementById("dashboardCard"),
  loginForm: document.getElementById("loginForm"),
  emailInput: document.getElementById("emailInput"),
  passwordInput: document.getElementById("passwordInput"),
  loginStatus: document.getElementById("loginStatus"),
  userEmailLabel: document.getElementById("userEmailLabel"),
  officeFilter: document.getElementById("officeFilter"),
  employeeFilter: document.getElementById("employeeFilter"),
  startDateInput: document.getElementById("startDateInput"),
  endDateInput: document.getElementById("endDateInput"),
  statusFilter: document.getElementById("statusFilter"),
  filterBtn: document.getElementById("filterBtn"),
  todayBtn: document.getElementById("todayBtn"),
  exportCsvBtn: document.getElementById("exportCsvBtn"),
  logoutBtn: document.getElementById("logoutBtn"),
  summaryStatus: document.getElementById("summaryStatus"),
  statTotalHadir: document.getElementById("statTotalHadir"),
  statSubHadir: document.getElementById("statSubHadir"),
  statLengkapPulang: document.getElementById("statLengkapPulang"),
  statBelumPulang: document.getElementById("statBelumPulang"),
  statLuarRadius: document.getElementById("statLuarRadius"),
  statLintasHari: document.getElementById("statLintasHari"),
  logsTbody: document.getElementById("logsTbody"),
  photoModal: document.getElementById("photoModal"),
  modalTitle: document.getElementById("modalTitle"),
  modalImg: document.getElementById("modalImg"),
  closeModalBtn: document.getElementById("closeModalBtn"),
};

function getLocalDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatTime(iso) {
  if (!iso) return "-";
  const dt = new Date(iso);
  return Number.isNaN(dt.getTime())
    ? String(iso)
    : dt.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatDistance(meters) {
  if (meters === null || meters === undefined || meters === "") return "-";
  const num = Number(meters);
  return Number.isFinite(num) ? `${num} m` : String(meters);
}

function escapeCsvCell(val) {
  const str = String(val ?? "");
  return `"${str.replace(/"/g, '""')}"`;
}

function renderStatusBadge(status) {
  if (!status) return "-";
  const cls = status === "valid" ? "ok" : "warn";
  const label = status === "valid" ? "Dalam Radius" : "Luar Radius";
  return `<span class="badge ${cls}">${label}</span>`;
}

function resolveOfficeInfo(officeId, employeeCode = "") {
  if (officeId && officesById.has(String(officeId))) {
    return officesById.get(String(officeId));
  }
  const code = String(employeeCode || "").trim().toUpperCase();
  if (code.startsWith("RSE-")) return FALLBACK_OFFICES.RSE;
  return FALLBACK_OFFICES.RSCC;
}

function applyStatusFilter(rows, statusMode = "all") {
  switch (statusMode) {
    case "out_of_radius":
      return rows.filter(
        (r) => r.status_in === "out_of_radius" || r.status_out === "out_of_radius"
      );
    case "open_shift":
      return rows.filter((r) => Boolean(r.clock_in_at) && !r.clock_out_at);
    case "cross_day":
      return rows.filter((r) => Boolean(r.is_cross_day));
    default:
      return rows;
  }
}

function renderSummaryStats(rows) {
  const totalHadir = rows.filter((r) => Boolean(r.clock_in_at)).length;
  const lengkapPulang = rows.filter((r) => Boolean(r.clock_in_at) && Boolean(r.clock_out_at)).length;
  const belumPulang = rows.filter((r) => Boolean(r.clock_in_at) && !r.clock_out_at).length;
  const luarRadius = rows.filter(
    (r) => r.status_in === "out_of_radius" || r.status_out === "out_of_radius"
  ).length;
  const lintasHari = rows.filter((r) => Boolean(r.is_cross_day)).length;

  const selectedOfficeCode = el.officeFilter?.value || "ALL";
  const activeEmployeesCount = Array.from(employeesById.values()).filter((e) => {
    if (!e.is_active) return false;
    if (selectedOfficeCode === "ALL") return true;
    return resolveOfficeInfo(e.office_id, e.employee_code).office_code === selectedOfficeCode;
  }).length;

  if (el.statTotalHadir) el.statTotalHadir.textContent = String(totalHadir);
  if (el.statSubHadir) {
    el.statSubHadir.textContent = activeEmployeesCount
      ? `Staf aktif (${selectedOfficeCode}): ${activeEmployeesCount}`
      : "Dari filter aktif";
  }
  if (el.statLengkapPulang) el.statLengkapPulang.textContent = String(lengkapPulang);
  if (el.statBelumPulang) el.statBelumPulang.textContent = String(belumPulang);
  if (el.statLuarRadius) el.statLuarRadius.textContent = String(luarRadius);
  if (el.statLintasHari) el.statLintasHari.textContent = `Lintas hari: ${lintasHari}`;
}

async function loadOffices() {
  officesById.clear();
  officeIdByCode.clear();

  const { data, error } = await supabaseClient
    .from("offices")
    .select("id, office_code, office_name")
    .order("office_code", { ascending: true });

  if (error) return;

  for (const off of data || []) {
    officesById.set(String(off.id), off);
    officeIdByCode.set(String(off.office_code).toUpperCase(), String(off.id));
  }
}

function populateEmployeeDropdown(officeCode = "ALL") {
  const prevValue = el.employeeFilter.value;
  el.employeeFilter.innerHTML = `<option value="">Semua Karyawan</option>`;

  const list = Array.from(employeesById.values()).filter((emp) => {
    if (officeCode === "ALL") return true;
    return resolveOfficeInfo(emp.office_id, emp.employee_code).office_code === officeCode;
  });

  for (const emp of list) {
    const opt = document.createElement("option");
    opt.value = String(emp.id);
    const code = emp.employee_code || emp.nik || emp.code || "";
    const name = emp.full_name || emp.name || emp.id;
    const offCode = resolveOfficeInfo(emp.office_id, code).office_code;
    opt.textContent = `${code ? code + " - " : ""}${name} [${offCode}]${emp.is_active === false ? " (Nonaktif)" : ""}`;
    el.employeeFilter.appendChild(opt);
  }

  if (prevValue && list.some((e) => String(e.id) === String(prevValue))) {
    el.employeeFilter.value = prevValue;
  } else {
    el.employeeFilter.value = "";
  }
}

async function loadEmployees() {
  const { data, error } = await supabaseClient
    .from("employees")
    .select("*")
    .order("employee_code", { ascending: true });

  if (error) {
    el.summaryStatus.textContent = `Gagal memuat karyawan: ${error.message}`;
    return;
  }

  employeesById.clear();
  for (const emp of data || []) {
    employeesById.set(String(emp.id), emp);
  }

  populateEmployeeDropdown(el.officeFilter?.value || "ALL");
}

function applyCurrentFilterAndRender(startDate, endDate) {
  const officeCode = el.officeFilter?.value || "ALL";
  const statusMode = el.statusFilter?.value || "all";

  const byOffice =
    officeCode === "ALL"
      ? fetchedRows
      : fetchedRows.filter((r) => r.kode_cabang === officeCode);

  currentRows = applyStatusFilter(byOffice, statusMode);
  renderRows();
  el.summaryStatus.textContent =
    `Menampilkan ${currentRows.length} dari ${fetchedRows.length} catatan (${startDate} s/d ${endDate}, cabang: ${officeCode}, status: ${statusMode}).`;
}

async function fetchAttendanceLogs({ employeeId = "", startDate, endDate }) {
  el.summaryStatus.textContent = "Memuat data presensi...";
  let query = supabaseClient
    .from("attendance_logs")
    .select("*")
    .gte("work_date", startDate)
    .lte("work_date", endDate)
    .order("work_date", { ascending: false })
    .order("clock_in_at", { ascending: false });

  if (employeeId) {
    query = query.eq("employee_id", employeeId);
  }

  const { data, error } = await query;
  if (error) {
    fetchedRows = [];
    currentRows = [];
    renderSummaryStats([]);
    el.summaryStatus.textContent = `Gagal memuat presensi: ${error.message}`;
    return;
  }

  fetchedRows = (data || []).map((row) => {
    const emp = employeesById.get(String(row.employee_id)) || {};
    const empCode = emp.employee_code || emp.nik || emp.code || "-";
    const officeInfo = resolveOfficeInfo(row.office_id || emp.office_id, empCode);
    return {
      ...row,
      employee_code: empCode,
      full_name: emp.full_name || emp.name || row.employee_id,
      kode_cabang: officeInfo.office_code,
      nama_cabang: officeInfo.office_name,
    };
  });

  applyCurrentFilterAndRender(startDate, endDate);
}

function renderRows() {
  renderSummaryStats(currentRows);
  if (!currentRows.length) {
    el.logsTbody.innerHTML =
      `<tr><td colspan="12" class="muted">Tidak ada data presensi pada filter ini.</td></tr>`;
    return;
  }

  el.logsTbody.innerHTML = currentRows
    .map((r, idx) => {
      const shiftDate = r.shift_date || r.work_date || "-";
      const selfieBtns = [
        r.clock_in_selfie_path
          ? `<button type="button" data-idx="${idx}" data-kind="in" style="width:auto;padding:4px 8px;font-size:12px;">Masuk</button>`
          : "",
        r.clock_out_selfie_path
          ? `<button type="button" data-idx="${idx}" data-kind="out" class="secondary" style="width:auto;padding:4px 8px;font-size:12px;">Pulang</button>`
          : "",
      ]
        .filter(Boolean)
        .join(" ") || "-";

      return `
        <tr>
          <td>${shiftDate}</td>
          <td><span class="branch-badge">${r.kode_cabang}</span></td>
          <td>${r.employee_code}</td>
          <td>${r.full_name}</td>
          <td>${formatTime(r.clock_in_at)}</td>
          <td>${formatDistance(r.clock_in_distance_m)}</td>
          <td>${renderStatusBadge(r.status_in)}</td>
          <td>${formatTime(r.clock_out_at)}</td>
          <td>${formatDistance(r.clock_out_distance_m)}</td>
          <td>${renderStatusBadge(r.status_out)}</td>
          <td>${r.is_cross_day ? "Ya" : "Tidak"}</td>
          <td>${selfieBtns}</td>
        </tr>
      `;
    })
    .join("");
}

function downloadCsv() {
  if (!currentRows.length) {
    alert("Tidak ada data untuk diunduh.");
    return;
  }

  const headers = [
    "tanggal_shift",
    "work_date",
    "kode_cabang",
    "nama_cabang",
    "kode_karyawan",
    "nama_karyawan",
    "clock_in_at",
    "status_in",
    "jarak_masuk_m",
    "clock_out_at",
    "status_out",
    "jarak_pulang_m",
    "lintas_hari",
  ];

  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...currentRows.map((r) =>
      [
        r.shift_date || r.work_date || "",
        r.work_date || "",
        r.kode_cabang || "",
        r.nama_cabang || "",
        r.employee_code,
        r.full_name,
        r.clock_in_at || "",
        r.status_in || "",
        r.clock_in_distance_m ?? "",
        r.clock_out_at || "",
        r.status_out || "",
        r.clock_out_distance_m ?? "",
        r.is_cross_day ? "Ya" : "Tidak",
      ]
        .map(escapeCsvCell)
        .join(",")
    ),
  ];

  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const start = el.startDateInput.value || "rekap";
  const end = el.endDateInput.value || "presensi";
  const officeCode = el.officeFilter?.value || "ALL";
  const link = document.createElement("a");
  link.href = url;
  link.download = `presensi_${officeCode}_${start}_sd_${end}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

async function openSelfieModal(row, kind) {
  const path = kind === "out" ? row.clock_out_selfie_path : row.clock_in_selfie_path;
  if (!path) return;

  const { data, error } = await supabaseClient.storage.from(BUCKET_NAME).createSignedUrl(path, 60);
  if (error || !data?.signedUrl) {
    alert(`Gagal membuka foto: ${error?.message || "URL tidak tersedia"}`);
    return;
  }

  el.modalTitle.textContent = `${row.full_name} [${row.kode_cabang}] — Selfie ${kind === "out" ? "Pulang" : "Kehadiran"}`;
  el.modalImg.src = data.signedUrl;
  el.photoModal.classList.add("open");
}

function setTodayFilters() {
  const today = getLocalDateString();
  el.startDateInput.value = today;
  el.endDateInput.value = today;
}

async function handleFilterSubmit() {
  const startDate = el.startDateInput.value || getLocalDateString();
  const endDate = el.endDateInput.value || startDate;
  await fetchAttendanceLogs({
    employeeId: el.employeeFilter.value,
    startDate,
    endDate,
  });
}

async function syncAuthUi() {
  const { data } = await supabaseClient.auth.getSession();
  const session = data?.session;

  if (!session) {
    el.loginCard.style.display = "block";
    el.dashboardCard.style.display = "none";
    return;
  }

  el.loginCard.style.display = "none";
  el.dashboardCard.style.display = "block";
  el.userEmailLabel.textContent = `Login sebagai: ${session.user.email}`;

  setTodayFilters();

  try {
    await loadOffices();
    await loadEmployees();
  } catch (err) {
    el.summaryStatus.textContent = `Gagal memuat master data: ${err?.message || err}`;
  }

  await handleFilterSubmit();
}

el.loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  el.loginStatus.textContent = "Memverifikasi akun...";
  const { error } = await supabaseClient.auth.signInWithPassword({
    email: el.emailInput.value.trim(),
    password: el.passwordInput.value,
  });
  if (error) {
    el.loginStatus.textContent = `Login gagal: ${error.message}`;
    return;
  }
  await syncAuthUi();
});

el.logoutBtn.addEventListener("click", async () => {
  await supabaseClient.auth.signOut();
  await syncAuthUi();
});

el.todayBtn.addEventListener("click", async () => {
  if (el.officeFilter) el.officeFilter.value = "ALL";
  populateEmployeeDropdown("ALL");
  el.employeeFilter.value = "";
  if (el.statusFilter) el.statusFilter.value = "all";
  setTodayFilters();
  await handleFilterSubmit();
});

el.officeFilter?.addEventListener("change", () => {
  populateEmployeeDropdown(el.officeFilter.value || "ALL");
  const startDate = el.startDateInput.value || getLocalDateString();
  const endDate = el.endDateInput.value || startDate;
  applyCurrentFilterAndRender(startDate, endDate);
});

el.statusFilter?.addEventListener("change", () => {
  const startDate = el.startDateInput.value || getLocalDateString();
  const endDate = el.endDateInput.value || startDate;
  applyCurrentFilterAndRender(startDate, endDate);
});

el.filterBtn.addEventListener("click", handleFilterSubmit);
el.exportCsvBtn.addEventListener("click", downloadCsv);

el.logsTbody.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-idx]");
  if (!btn) return;
  const row = currentRows[Number(btn.dataset.idx)];
  if (row) openSelfieModal(row, btn.dataset.kind);
});

el.closeModalBtn.addEventListener("click", () => {
  el.photoModal.classList.remove("open");
  el.modalImg.removeAttribute("src");
});

supabaseClient.auth.onAuthStateChange((_event, session) => {
  if (!session) {
    el.loginCard.style.display = "block";
    el.dashboardCard.style.display = "none";
  }
});

document.addEventListener("DOMContentLoaded", syncAuthUi);
