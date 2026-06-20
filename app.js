// Configuration & Constants
const SHEET_GVIZ_URL = 'https://docs.google.com/spreadsheets/d/1WXUrmFFe80vTfBGK4i0sji-cGE7i5R6mLaH3vFdgx88/gviz/tq';

// App State
let projectsData = [];
let filteredProjects = [];
let departmentsList = [];
let currentSort = { column: 'id', direction: 'asc' };
let filters = { search: '', dept: '', status: '' };

// Chart Instances (to destroy/recreate on update)
let budgetChartInstance = null;
let statusChartInstance = null;

// DOM Elements
const kpiTotalProjects = document.getElementById('kpiTotalProjects');
const kpiTotalBudget = document.getElementById('kpiTotalBudget');
const kpiTotalSpent = document.getElementById('kpiTotalSpent');
const kpiSpentPercent = document.getElementById('kpiSpentPercent');
const kpiTotalRemaining = document.getElementById('kpiTotalRemaining');
const kpiRemainingPercent = document.getElementById('kpiRemainingPercent');
const kpiAvgProgress = document.getElementById('kpiAvgProgress');
const lastUpdated = document.getElementById('lastUpdated');

const searchInput = document.getElementById('searchInput');
const deptFilter = document.getElementById('deptFilter');
const statusFilter = document.getElementById('statusFilter');
const resetFiltersBtn = document.getElementById('resetFiltersBtn');
const resultsCount = document.getElementById('resultsCount');
const tableBody = document.getElementById('tableBody');
const refreshBtn = document.getElementById('refreshBtn');

const themeToggleBtn = document.getElementById('themeToggleBtn');
const sunIcon = document.getElementById('sunIcon');
const moonIcon = document.getElementById('moonIcon');

const detailsModal = document.getElementById('detailsModal');
const closeModalBtn = document.getElementById('closeModalBtn');

// Helper formatting functions
function formatNumber(num) {
  return new Intl.NumberFormat('th-TH').format(num);
}

function formatCurrency(num) {
  return new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' }).format(num).replace('฿', '฿ ');
}

function parseCurrency(str) {
  if (!str) return 0;
  // Remove commas, currency symbols, and spaces
  const cleanStr = str.toString().replace(/[$,฿\s]/g, '').replace(/,/g, '');
  const parsed = parseFloat(cleanStr);
  return isNaN(parsed) ? 0 : parsed;
}

function parseProgress(str) {
  if (!str) return 0;
  const parsed = parseFloat(str.toString().replace(/%/g, ''));
  return isNaN(parsed) ? 0 : parsed;
}

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  loadData();
  setupEventListeners();
});

// Theme Management
function initTheme() {
  const savedTheme = localStorage.getItem('theme') || 'light';
  if (savedTheme === 'dark') {
    document.body.classList.add('dark-theme');
    sunIcon.style.display = 'block';
    moonIcon.style.display = 'none';
  } else {
    document.body.classList.remove('dark-theme');
    sunIcon.style.display = 'none';
    moonIcon.style.display = 'block';
  }
}

function toggleTheme() {
  const isDark = document.body.classList.toggle('dark-theme');
  localStorage.setItem('theme', isDark ? 'dark' : 'light');
  if (isDark) {
    sunIcon.style.display = 'block';
    moonIcon.style.display = 'none';
  } else {
    sunIcon.style.display = 'none';
    moonIcon.style.display = 'block';
  }
  
  // Update chart text colors for dark/light themes
  if (budgetChartInstance && statusChartInstance) {
    updateChartsTheme();
  }
}

// Fetch & Load Data using JSONP (bypasses CORS restrictions on localhost/file://)
function loadData() {
  showTableLoading();
  
  // Define callback globally
  window.myCallback = function(data) {
    // Cleanup script tag
    const script = document.getElementById('gviz-script');
    if (script) {
      script.remove();
    }
    
    // Process response
    if (data && data.status === 'ok' && data.table) {
      processParsedData(data.table);
    } else {
      showTableError('รูปแบบข้อมูลที่ได้รับจาก Google Sheets ไม่ถูกต้อง');
    }
  };

  // Dynamically append script tag to trigger JSONP call
  const script = document.createElement('script');
  script.id = 'gviz-script';
  script.src = `${SHEET_GVIZ_URL}?tqx=responseHandler:myCallback&t=${Date.now()}`;
  script.onerror = function() {
    showTableError('ไม่สามารถดึงข้อมูลจาก Google Sheets ได้ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต');
  };
  document.body.appendChild(script);
}

// Data Processing
function processParsedData(table) {
  const rows = table.rows;
  const cols = table.cols;
  
  // Find column indexes based on their labels to be order-independent
  const idIndex = cols.findIndex(c => c.label === 'รหัสโครงการ');
  const nameIndex = cols.findIndex(c => c.label === 'ชื่อโครงการ');
  const ownerIndex = cols.findIndex(c => c.label === 'ผู้รับผิดชอบ');
  const deptIndex = cols.findIndex(c => c.label === 'กลุ่มงาน');
  const budgetIndex = cols.findIndex(c => c.label === 'งบประมาณ');
  const spentIndex = cols.findIndex(c => c.label === 'ใช้ไปแล้ว');
  const remainingIndex = cols.findIndex(c => c.label === 'คงเหลือ');
  const progressIndex = cols.findIndex(c => c.label === 'ความคืบหน้า');
  const statusIndex = cols.findIndex(c => c.label === 'สถานะ');
  
  projectsData = rows.map(row => {
    const c = row.c;
    
    // Safely extract cell value
    const cellVal = (idx) => {
      if (idx === -1 || !c || !c[idx]) return null;
      return c[idx].v;
    };
    
    const id = cellVal(idIndex) !== null ? cellVal(idIndex).toString() : '';
    const name = cellVal(nameIndex) !== null ? cellVal(nameIndex).toString() : 'ไม่มีชื่อโครงการ';
    const owner = cellVal(ownerIndex) !== null ? cellVal(ownerIndex).toString() : 'ไม่ระบุ';
    const dept = cellVal(deptIndex) !== null ? cellVal(deptIndex).toString() : 'ทั่วไป';
    
    const budgetVal = cellVal(budgetIndex);
    const budget = typeof budgetVal === 'number' ? budgetVal : 0;
    
    const spentVal = cellVal(spentIndex);
    const spent = typeof spentVal === 'number' ? spentVal : 0;
    
    const remainingVal = cellVal(remainingIndex);
    const remaining = typeof remainingVal === 'number' ? remainingVal : (budget - spent);
    
    const progressVal = cellVal(progressIndex);
    const progress = typeof progressVal === 'number' ? progressVal : 0;
    
    const status = cellVal(statusIndex) !== null ? cellVal(statusIndex).toString() : 'ยังไม่ดำเนินการ';
    
    return {
      id,
      name,
      owner,
      dept,
      budget,
      spent,
      remaining,
      progress: parseFloat(progress.toFixed(2)),
      status
    };
  }).filter(p => p.id !== ''); // exclude empty rows or spacers

  // Extract unique departments for dropdown
  const depts = [...new Set(projectsData.map(p => p.dept))].filter(d => d).sort();
  departmentsList = depts;
  
  populateDeptDropdown(depts);
  
  // Set current date/time for Last Updated
  const now = new Date();
  lastUpdated.textContent = now.toLocaleDateString('th-TH', { 
    year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit' 
  }) + ' น. (อัปเดตอัตโนมัติ)';

  // Initial Filter and Render
  applyFilters();
}


// UI Populators
function populateDeptDropdown(depts) {
  // Preserve first option (All)
  deptFilter.innerHTML = '<option value="">กลุ่มงานทั้งหมด</option>';
  depts.forEach(dept => {
    const option = document.createElement('option');
    option.value = dept;
    option.textContent = dept;
    deptFilter.appendChild(option);
  });
}

function calculateKPIs(projects) {
  const totalProjects = projects.length;
  const totalBudget = projects.reduce((sum, p) => sum + p.budget, 0);
  const totalSpent = projects.reduce((sum, p) => sum + p.spent, 0);
  const totalRemaining = projects.reduce((sum, p) => sum + p.remaining, 0);
  const avgProgress = totalProjects > 0 
    ? (projects.reduce((sum, p) => sum + p.progress, 0) / totalProjects) 
    : 0;

  // Render KPI values
  kpiTotalProjects.textContent = formatNumber(totalProjects);
  kpiTotalBudget.textContent = formatCurrency(totalBudget);
  kpiTotalSpent.textContent = formatCurrency(totalSpent);
  kpiTotalRemaining.textContent = formatCurrency(totalRemaining);
  kpiAvgProgress.textContent = avgProgress.toFixed(2) + '%';

  // Spent percentage description
  if (totalBudget > 0) {
    const spentPercent = (totalSpent / totalBudget) * 100;
    kpiSpentPercent.textContent = `คิดเป็น ${spentPercent.toFixed(1)}% ของงบทั้งหมด`;
    
    const remainingPercent = (totalRemaining / totalBudget) * 100;
    kpiRemainingPercent.textContent = `คิดเป็น ${remainingPercent.toFixed(1)}% ของงบทั้งหมด`;
  } else {
    kpiSpentPercent.textContent = 'คิดเป็น 0% ของงบทั้งหมด';
    kpiRemainingPercent.textContent = 'คิดเป็น 0% ของงบทั้งหมด';
  }
}

// Setup and Update Charts
function setupCharts(projects) {
  const isDark = document.body.classList.contains('dark-theme');
  const textColor = isDark ? '#cbd5e1' : '#475569';
  const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(226, 232, 240, 0.8)';

  // --- Chart 1: Budget by Department ---
  // Aggregate budget and spent by department
  const deptBudgets = {};
  projectsData.forEach(p => {
    if (!deptBudgets[p.dept]) {
      deptBudgets[p.dept] = { budget: 0, spent: 0 };
    }
    deptBudgets[p.dept].budget += p.budget;
    deptBudgets[p.dept].spent += p.spent;
  });

  const deptLabels = Object.keys(deptBudgets);
  const budgetsData = deptLabels.map(d => deptBudgets[d].budget);
  const spentsData = deptLabels.map(d => deptBudgets[d].spent);

  if (budgetChartInstance) {
    budgetChartInstance.destroy();
  }

  const ctxBudget = document.getElementById('budgetChart').getContext('2d');
  budgetChartInstance = new Chart(ctxBudget, {
    type: 'bar',
    data: {
      labels: deptLabels,
      datasets: [
        {
          label: 'งบประมาณที่จัดสรร',
          data: budgetsData,
          backgroundColor: isDark ? 'rgba(59, 130, 246, 0.85)' : 'rgba(15, 76, 129, 0.85)',
          borderColor: isDark ? '#3b82f6' : '#0f4c81',
          borderWidth: 1,
          borderRadius: 4
        },
        {
          label: 'งบประมาณที่ใช้ไป',
          data: spentsData,
          backgroundColor: 'rgba(217, 119, 6, 0.85)',
          borderColor: '#d97706',
          borderWidth: 1,
          borderRadius: 4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: 'y',
      plugins: {
        legend: {
          labels: { color: textColor, font: { family: 'Sarabun', size: 12 } }
        },
        tooltip: {
          titleFont: { family: 'Sarabun', size: 13 },
          bodyFont: { family: 'Sarabun', size: 12 },
          callbacks: {
            label: function(context) {
              return ' ' + context.dataset.label + ': ' + formatCurrency(context.raw);
            }
          }
        }
      },
      scales: {
        x: {
          grid: { color: gridColor },
          ticks: {
            color: textColor,
            font: { family: 'Sarabun', size: 10 },
            callback: function(value) {
              if (value >= 1e6) return (value / 1e6).toFixed(1) + 'M';
              if (value >= 1e3) return (value / 1e3).toFixed(0) + 'k';
              return value;
            }
          }
        },
        y: {
          grid: { display: false },
          ticks: { color: textColor, font: { family: 'Sarabun', size: 11, weight: '500' } }
        }
      }
    }
  });

  // --- Chart 2: Status Distribution ---
  // Count projects per status (overall, not just filtered ones, to show global view)
  const statusCounts = {
    'ยังไม่ดำเนินการ': 0,
    'อยู่ระหว่างดำเนินการ': 0,
    'ดำเนินการแล้ว': 0
  };
  projects.forEach(p => {
    if (statusCounts[p.status] !== undefined) {
      statusCounts[p.status]++;
    }
  });

  if (statusChartInstance) {
    statusChartInstance.destroy();
  }

  const ctxStatus = document.getElementById('statusChart').getContext('2d');
  statusChartInstance = new Chart(ctxStatus, {
    type: 'doughnut',
    data: {
      labels: Object.keys(statusCounts),
      datasets: [{
        data: Object.values(statusCounts),
        backgroundColor: [
          'rgba(3, 105, 161, 0.8)',   // info/blue for not started
          'rgba(161, 98, 7, 0.8)',   // warning/yellow for in progress
          'rgba(21, 128, 61, 0.8)'    // success/green for completed
        ],
        borderColor: isDark ? '#111827' : '#ffffff',
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: textColor, font: { family: 'Sarabun', size: 11 } }
        },
        tooltip: {
          titleFont: { family: 'Sarabun', size: 13 },
          bodyFont: { family: 'Sarabun', size: 12 }
        }
      },
      cutout: '65%'
    }
  });
}

function updateChartsTheme() {
  const isDark = document.body.classList.contains('dark-theme');
  const textColor = isDark ? '#cbd5e1' : '#475569';
  const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(226, 232, 240, 0.8)';
  const borderDoughnutColor = isDark ? '#111827' : '#ffffff';

  if (budgetChartInstance) {
    budgetChartInstance.options.plugins.legend.labels.color = textColor;
    budgetChartInstance.options.scales.x.grid.color = gridColor;
    budgetChartInstance.options.scales.x.ticks.color = textColor;
    budgetChartInstance.options.scales.y.ticks.color = textColor;
    budgetChartInstance.data.datasets[0].backgroundColor = isDark ? 'rgba(59, 130, 246, 0.85)' : 'rgba(15, 76, 129, 0.85)';
    budgetChartInstance.data.datasets[0].borderColor = isDark ? '#3b82f6' : '#0f4c81';
    budgetChartInstance.update();
  }

  if (statusChartInstance) {
    statusChartInstance.options.plugins.legend.labels.color = textColor;
    statusChartInstance.data.datasets[0].borderColor = borderDoughnutColor;
    statusChartInstance.update();
  }
}

// Table Render, Search & Filters
function applyFilters() {
  filters.search = searchInput.value.toLowerCase().trim();
  filters.dept = deptFilter.value;
  filters.status = statusFilter.value;

  filteredProjects = projectsData.filter(project => {
    const matchesSearch = project.name.toLowerCase().includes(filters.search) || 
                          project.owner.toLowerCase().includes(filters.search) ||
                          project.id.toLowerCase().includes(filters.search);
    const matchesDept = !filters.dept || project.dept === filters.dept;
    const matchesStatus = !filters.status || project.status === filters.status;

    return matchesSearch && matchesDept && matchesStatus;
  });

  // Calculate KPIs based on either the entire set or filtered set.
  // Executives prefer seeing global stats, but table counts should show filtered totals.
  // We'll compute KPIs on the filtered projects so the dashboard reacts dynamically.
  calculateKPIs(filteredProjects);
  setupCharts(filteredProjects);
  
  sortData(false); // Sort and render table
}

function sortData(toggle = true) {
  const { column, direction } = currentSort;
  
  if (toggle) {
    // If called from user click, sort direction might change. 
    // Handled in triggerSort()
  }

  filteredProjects.sort((a, b) => {
    let valA = a[column];
    let valB = b[column];

    // Handle string comparisons
    if (typeof valA === 'string') {
      return direction === 'asc' 
        ? valA.localeCompare(valB, 'th') 
        : valB.localeCompare(valA, 'th');
    }
    
    // Handle number comparisons (budget, progress etc)
    return direction === 'asc' ? valA - valB : valB - valA;
  });

  renderTable();
}

function triggerSort(column) {
  if (currentSort.column === column) {
    currentSort.direction = currentSort.direction === 'asc' ? 'desc' : 'asc';
  } else {
    currentSort.column = column;
    currentSort.direction = 'asc';
  }

  // Update sort headers arrows UI
  const headers = document.querySelectorAll('th[data-sort]');
  headers.forEach(header => {
    const col = header.getAttribute('data-sort');
    const icon = document.getElementById(`sort-icon-${col}`);
    if (col === currentSort.column) {
      icon.textContent = currentSort.direction === 'asc' ? '▲' : '▼';
      header.style.color = 'var(--primary)';
    } else {
      icon.textContent = '↕';
      header.style.color = '';
    }
  });

  sortData(false);
}

function renderTable() {
  resultsCount.textContent = `พบ ${filteredProjects.length} โครงการ`;
  
  if (filteredProjects.length === 0) {
    tableBody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align: center; padding: 4rem; color: var(--text-muted);">
          ไม่พบข้อมูลตามตัวเลือกและคำค้นหาของคุณ
        </td>
      </tr>
    `;
    return;
  }

  tableBody.innerHTML = '';
  
  filteredProjects.forEach(p => {
    const tr = document.createElement('tr');
    tr.dataset.id = p.id;
    
    // Assign status class
    let statusClass = 'status-notstarted';
    if (p.status === 'ดำเนินการแล้ว') statusClass = 'status-completed';
    else if (p.status === 'อยู่ระหว่างดำเนินการ') statusClass = 'status-inprogress';

    tr.innerHTML = `
      <td style="font-family: var(--font-latin); font-weight: 600; color: var(--text-secondary);">${p.id}</td>
      <td style="font-weight: 500; max-width: 250px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${p.name}">${p.name}</td>
      <td>${p.owner}</td>
      <td>${p.dept}</td>
      <td class="num-cell" style="font-weight: 600;">${formatNumber(p.budget)}</td>
      <td class="num-cell">${formatNumber(p.spent)}</td>
      <td class="num-cell" style="color: ${p.remaining < 0 ? '#ef4444' : 'inherit'}">${formatNumber(p.remaining)}</td>
      <td>
        <div class="progress-container">
          <div class="progress-bar-bg">
            <div class="progress-bar-fill" style="width: ${p.progress}%;"></div>
          </div>
          <span class="progress-text">${p.progress}%</span>
        </div>
      </td>
      <td><span class="badge ${statusClass}">${p.status}</span></td>
    `;
    
    tr.addEventListener('click', () => showDetails(p.id));
    tableBody.appendChild(tr);
  });
}

// Modal View Details
function showDetails(projectId) {
  const project = projectsData.find(p => p.id === projectId);
  if (!project) return;

  document.getElementById('modalProjectName').textContent = project.name;
  document.getElementById('modalProjectId').textContent = project.id;
  document.getElementById('modalProjectDept').textContent = project.dept;
  document.getElementById('modalProjectOwner').textContent = project.owner;
  document.getElementById('modalProjectStatus').textContent = project.status;
  
  // Status Class on modal
  const statusBadgeVal = document.getElementById('modalProjectStatus');
  statusBadgeVal.className = 'modal-value badge';
  if (project.status === 'ดำเนินการแล้ว') {
    statusBadgeVal.classList.add('status-completed');
  } else if (project.status === 'อยู่ระหว่างดำเนินการ') {
    statusBadgeVal.classList.add('status-inprogress');
  } else {
    statusBadgeVal.classList.add('status-notstarted');
  }

  // Progress UI
  document.getElementById('modalProgressFill').style.width = project.progress + '%';
  document.getElementById('modalProgressText').textContent = project.progress + '%';

  // Budget
  document.getElementById('modalProjectBudget').textContent = formatCurrency(project.budget);
  document.getElementById('modalProjectSpent').textContent = formatCurrency(project.spent);
  
  const remainingEl = document.getElementById('modalProjectRemaining');
  remainingEl.textContent = formatCurrency(project.remaining);
  if (project.remaining < 0) {
    remainingEl.style.color = '#ef4444';
  } else {
    remainingEl.style.color = 'var(--text-primary)';
  }

  // Display modal
  detailsModal.classList.add('show');
}

function closeModal() {
  detailsModal.classList.remove('show');
}

// Loading and Error Indicators
function showTableLoading() {
  tableBody.innerHTML = `
    <tr>
      <td colspan="9" style="text-align: center; padding: 4rem;">
        <div style="display: flex; flex-direction: column; align-items: center; gap: 1rem; color: var(--text-secondary);">
          <span class="status-dot" style="width: 16px; height: 16px;"></span>
          <span style="font-weight: 500;">กำลังโหลดข้อมูลล่าสุดจาก Google Sheets...</span>
        </div>
      </td>
    </tr>
  `;
}

function showTableError(message) {
  tableBody.innerHTML = `
    <tr>
      <td colspan="9" style="text-align: center; padding: 4rem;">
        <div style="display: flex; flex-direction: column; align-items: center; gap: 1rem; color: #ef4444;">
          <span style="font-size: 2rem;">⚠️</span>
          <span style="font-weight: 600;">เกิดข้อผิดพลาดในการโหลดข้อมูล</span>
          <span style="font-size: 0.875rem; color: var(--text-secondary); max-width: 400px;">${message}</span>
          <button onclick="loadData()" class="refresh-btn" style="background: #ef4444; margin-top: 1rem;">
            ลองใหม่อีกครั้ง
          </button>
        </div>
      </td>
    </tr>
  `;
}

// Event Listeners setup
function setupEventListeners() {
  // Theme toggle
  themeToggleBtn.addEventListener('click', toggleTheme);
  
  // Refresh button
  refreshBtn.addEventListener('click', () => {
    // Add simple rotation animation style to refresh icon
    const icon = refreshBtn.querySelector('svg');
    icon.style.transform = 'rotate(360deg)';
    icon.style.transition = 'transform 0.6s ease';
    
    loadData();
    
    setTimeout(() => {
      icon.style.transform = 'none';
      icon.style.transition = 'none';
    }, 600);
  });

  // Filter and search elements
  searchInput.addEventListener('input', applyFilters);
  deptFilter.addEventListener('change', applyFilters);
  statusFilter.addEventListener('change', applyFilters);
  
  // Reset filters
  resetFiltersBtn.addEventListener('click', () => {
    searchInput.value = '';
    deptFilter.value = '';
    statusFilter.value = '';
    applyFilters();
  });

  // Sorting
  const headers = document.querySelectorAll('th[data-sort]');
  headers.forEach(header => {
    header.addEventListener('click', () => {
      const col = header.getAttribute('data-sort');
      triggerSort(col);
    });
  });

  // Close Modal
  closeModalBtn.addEventListener('click', closeModal);
  
  window.addEventListener('click', (e) => {
    if (e.target === detailsModal) {
      closeModal();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && detailsModal.classList.contains('show')) {
      closeModal();
    }
  });
}
