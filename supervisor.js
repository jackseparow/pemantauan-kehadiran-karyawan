const SUPABASE_URL = "https://mnazsfktwborbbjvmpwu.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_bzXyXcyOcJ2jGESFSXF0tg_EDb681iy";
const BUCKET_NAME = "selfie_attendance";

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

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
  const activeEmployeesCount = Array.from(employeesById.values()).filter((e) => e.is_active).length;

  if (el.statTotalHadir) el.statTotalHadir.textContent = String(totalHadir);
  if (el.statSubHadir) {
    el.statSubHadir.textContent = activeEmployeesCount
      ? `Staf aktif terdaftar: ${activeEmployeesCount}`
      : "Dari filter aktif";
  }
  if (el.statLengkapPulang) el.statLengkapPulang.textContent = String(lengkapPulang);
  if (el.statBelumPulang) el.statBelumPulang.textContent = String(belumPulang);
  if (el.statLuarRadius) el.statLuarRadius.textContent = String(luarRadius);
  if (el.statLintasHari) el.statLintasHari.textContent = `Lintas hari: ${lintasHari}`;
}

async function loadEmployees() {
  const { data, error } = await supabaseClient
    .from("employees")
    .select("id, employee_code, full_name, is_active")
    .order("employee_code", { ascending: true });

  if (error) throw error;

  employeesById.clear();
  el.employeeFilter.innerHTML = `<option value="">Semua Karyawan</option>`;
  for (const emp of data || []) {
    employeesById.set(String(emp.id), emp);
    const opt = document.createElement("option");
    opt.value = String(emp.id);
    opt.textContent = `${emp.employee_code ? emp.employee_code + " - " : ""}${emp.full_name}${emp.is_active ? "" : " (Nonaktif)"}`;
    el.employeeFilter.appendChild(opt);
  }
}

function applyCurrentFilterAndRender(startDate, endDate) {
  const mode = el.statusFilter?.value || "all";
  currentRows = applyStatusFilter(fetchedRows, mode);
  renderRows();
  el.summaryStatus.textContent =
    `Menampilkan ${currentRows.length} dari ${fetchedRows.length} catatan (${startDate} s/d ${endDate}, filter: ${mode}).`;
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
    return {
      ...row,
      employee_code: emp.employee_code || "-",
      full_name: emp.full_name || row.employee_id,
    };
  });

  applyCurrentFilterAndRender(startDate, endDate);
}

function renderRows() {
  renderSummaryStats(currentRows);
  if (!currentRows.length) {
    el.logsTbody.innerHTML =
      `<tr><td colspan="11" class="muted">Tidak ada data presensi pada filter ini.</td></tr>`;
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
  const link = document.createElement("a");
  link.href = url;
  link.download = `presensi_${start}_sd_${end}.csv`;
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

  el.modalTitle.textContent = `${row.full_name} — Selfie ${kind === "out" ? "Pulang" : "Kehadiran"}`;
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

  await loadEmployees();
  setTodayFilters();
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
  el.employeeFilter.value = "";
  if (el.statusFilter) el.statusFilter.value = "all";
  setTodayFilters();
  await handleFilterSubmit();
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
