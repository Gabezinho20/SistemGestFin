// ==========================================================================
// CONFIGURATION & GLOBAL STATE
// ==========================================================================

const STATE = {
    isLoggedIn: false,
    username: null,
    currentTab: 'dashboard',
    theme: 'dark', // 'dark', 'light', 'pink'
    startDate: '', // YYYY-MM-DD
    endDate: '',   // YYYY-MM-DD
    highlightedExpenseId: null, // ID of new expense to glow red for 5s
    highlightedIncomeId: null,  // ID of new income to glow green for 5s
    expensesExpanded: false,
    incomesExpanded: false,
    allExpenses: [],
    allIncomes: [],
    allLoans: [],
    charts: {
        comparison: null,
        leakage: null,
        weekly: null
    }
};

// ==========================================================================
// APP INITIALIZATION
// ==========================================================================

document.addEventListener('DOMContentLoaded', () => {
    // 1. Initialize default date range (current month)
    initDefaultDates();
    
    // 2. Load theme preference
    initTheme();
    
    // 3. Initialize icons
    lucide.createIcons();
    
    // 4. Bind event listeners
    setupPasswordToggles();
    setupNavigation();
    setupAuthListeners();
    setupTransactionListeners();
    setupModalListeners();
    setupFilterListeners();
    setupLoanListeners();
    
    // 5. Check user session status on startup
    checkAuthStatus();
});

// Initialize start/end dates to current month range
function initDefaultDates() {
    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    
    STATE.startDate = formatDateString(firstDay);
    STATE.endDate = formatDateString(lastDay);
    
    // Set values in date picker inputs
    document.getElementById('dash-start-date').value = STATE.startDate;
    document.getElementById('dash-end-date').value = STATE.endDate;
    
    updatePeriodDisplay();
}

function formatDateString(d) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function updatePeriodDisplay() {
    const lbl = document.getElementById('lbl-dashboard-period');
    if (lbl) {
        lbl.textContent = `${formatDatePt(STATE.startDate)} a ${formatDatePt(STATE.endDate)}`;
    }
}

// ==========================================================================
// SYSTEM THEME MANAGEMENT
// ==========================================================================

function initTheme() {
    const savedTheme = localStorage.getItem('sistemgestfin_theme') || 'dark';
    setTheme(savedTheme);
}

function setTheme(themeName) {
    STATE.theme = themeName;
    localStorage.setItem('sistemgestfin_theme', themeName);
    
    // Apply body classes
    document.body.className = ''; 
    document.body.classList.add(`theme-${themeName}`);
    
    // Update theme toggle buttons UI
    document.querySelectorAll('.theme-btn').forEach(btn => {
        if (btn.getAttribute('data-theme') === themeName) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
    
    // Redraw charts to align colors with active theme
    if (STATE.isLoggedIn) {
        loadDashboardData();
    }
}

function getThemeAccentColor() {
    if (STATE.theme === 'pink') return '#db2777';
    return '#6366f1'; // Indigo for Dark & Light Mode
}

function getThemeTextColor() {
    if (STATE.theme === 'dark') return '#f8fafc';
    if (STATE.theme === 'pink') return '#881337';
    return '#1f2937';
}

function getThemeMutedColor() {
    if (STATE.theme === 'dark') return '#94a3b8';
    if (STATE.theme === 'pink') return '#db2777';
    return '#6b7280';
}

// ==========================================================================
// PASSWORD TOGGLES UTILITY
// ==========================================================================

function setupPasswordToggles() {
    setupToggle('login-password', 'login-password-toggle');
    setupToggle('register-password', 'register-password-toggle');
    setupToggle('forgot-new-password', 'forgot-password-toggle');
}

function setupToggle(inputId, toggleId) {
    const input = document.getElementById(inputId);
    const toggle = document.getElementById(toggleId);
    if (!input || !toggle) return;
    
    toggle.addEventListener('click', () => {
        const type = input.getAttribute('type') === 'password' ? 'text' : 'password';
        input.setAttribute('type', type);
        
        const icon = toggle.querySelector('i');
        if (icon) {
            icon.setAttribute('data-lucide', type === 'password' ? 'eye' : 'eye-off');
            lucide.createIcons();
        }
    });
}

// ==========================================================================
// NOTIFICATIONS MANAGEMENT (Slide-in and fade-out in 5s)
// ==========================================================================

function showNotification(title, message, type = 'success') {
    const container = document.getElementById('notification-container');
    if (!container) return;
    
    const notification = document.createElement('div');
    notification.className = `notification glass-panel ${type}`;
    
    const iconName = type === 'success' ? 'check-circle' : 'alert-circle';
    
    notification.innerHTML = `
        <div class="notification-icon">
            <i data-lucide="${iconName}"></i>
        </div>
        <div class="notification-body">
            <h5>${title}</h5>
            <p>${message}</p>
        </div>
        <div class="notification-progress"></div>
    `;
    
    container.appendChild(notification);
    lucide.createIcons();
    
    setTimeout(() => {
        notification.classList.add('fade-out');
    }, 4600);
    
    setTimeout(() => {
        notification.remove();
    }, 5000);
}

// ==========================================================================
// SPA ROUTING AND NAVIGATION
// ==========================================================================

function setupNavigation() {
    // Auth screens links
    document.getElementById('go-to-register').addEventListener('click', () => switchAuthView('register'));
    document.getElementById('go-to-login').addEventListener('click', () => switchAuthView('login'));
    document.getElementById('go-to-forgot').addEventListener('click', () => switchAuthView('forgot'));
    document.getElementById('forgot-back-to-login').addEventListener('click', () => switchAuthView('login'));
    
    // Desktop Sidebar Tabs
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', () => {
            const tabName = item.getAttribute('data-tab');
            switchTab(tabName);
        });
    });

    // Mobile Bottom Nav Tabs
    document.querySelectorAll('.mobile-nav-item').forEach(item => {
        item.addEventListener('click', () => {
            const tabName = item.getAttribute('data-tab');
            switchTab(tabName);
        });
    });
    
    // Theme Selectors (desktop and mobile)
    document.querySelectorAll('.theme-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const theme = btn.getAttribute('data-theme');
            setTheme(theme);
        });
    });
    
    document.getElementById('logout-btn').addEventListener('click', handleLogout);
    const mobLogout = document.getElementById('mobile-logout-btn');
    if (mobLogout) mobLogout.addEventListener('click', handleLogout);
}

function switchAuthView(viewName) {
    document.getElementById('login-card').classList.add('hidden');
    document.getElementById('register-card').classList.add('hidden');
    document.getElementById('forgot-card').classList.add('hidden');
    
    if (viewName === 'login') {
        document.getElementById('login-card').classList.remove('hidden');
    } else if (viewName === 'register') {
        document.getElementById('register-card').classList.remove('hidden');
    } else if (viewName === 'forgot') {
        document.getElementById('forgot-card').classList.remove('hidden');
    }
}

function switchTab(tabName) {
    STATE.currentTab = tabName;
    
    // Sync both desktop sidebar and mobile bottom nav active classes
    document.querySelectorAll('.nav-item, .mobile-nav-item').forEach(item => {
        if (item.getAttribute('data-tab') === tabName) {
            item.classList.add('active');
        } else {
            item.classList.remove('active');
        }
    });
    
    document.getElementById('dashboard-tab').classList.add('hidden');
    document.getElementById('lancamentos-tab').classList.add('hidden');
    document.getElementById('emprestimos-tab').classList.add('hidden');
    document.getElementById('dashboard-tab').classList.remove('active');
    document.getElementById('lancamentos-tab').classList.remove('active');
    document.getElementById('emprestimos-tab').classList.remove('active');
    
    if (tabName === 'dashboard') {
        document.getElementById('dashboard-tab').classList.remove('hidden');
        document.getElementById('dashboard-tab').classList.add('active');
        document.getElementById('current-tab-title').textContent = "Visão Geral";
        document.getElementById('current-tab-subtitle').textContent = "Resumo e análise das suas finanças";
        loadDashboardData();
    } else if (tabName === 'lancamentos') {
        document.getElementById('lancamentos-tab').classList.remove('hidden');
        document.getElementById('lancamentos-tab').classList.add('active');
        document.getElementById('current-tab-title').textContent = "Planilha";
        document.getElementById('current-tab-subtitle').textContent = "Consulte, filtre e gerencie seus lançamentos";
        
        // Sync spreadsheet filter dates on initial tab click
        document.getElementById('filter-expense-start-date').value = STATE.startDate;
        document.getElementById('filter-expense-end-date').value = STATE.endDate;
        
        loadSpreadsheetData();
    } else if (tabName === 'emprestimos') {
        document.getElementById('emprestimos-tab').classList.remove('hidden');
        document.getElementById('emprestimos-tab').classList.add('active');
        document.getElementById('current-tab-title').textContent = "Empréstimos";
        document.getElementById('current-tab-subtitle').textContent = "Gerencie quem você deve pagar e acompanhe suas parcelas";
        
        loadLoansData();
    }
}

// ==========================================================================
// SESSION SERVICE
// ==========================================================================

async function checkAuthStatus() {
    try {
        const res = await fetch('/api/auth/status');
        const data = await res.json();
        
        if (data.logged_in) {
            handleLoginSuccess(data.username);
        } else {
            showLoginScreen();
        }
    } catch (e) {
        showLoginScreen();
    }
}

function showLoginScreen() {
    STATE.isLoggedIn = false;
    STATE.username = null;
    document.getElementById('app-container').classList.add('hidden');
    document.getElementById('auth-container').classList.remove('hidden');
    switchAuthView('login');
}

function handleLoginSuccess(username) {
    STATE.isLoggedIn = true;
    STATE.username = username;
    document.getElementById('user-display-name').textContent = username;
    const mobUser = document.getElementById('mobile-user-display-name');
    if (mobUser) mobUser.textContent = username;
    
    document.getElementById('auth-container').classList.add('hidden');
    document.getElementById('app-container').classList.remove('hidden');
    
    switchTab('dashboard');
}

function setupAuthListeners() {
    // LOGIN
    document.getElementById('login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('login-username').value;
        const password = document.getElementById('login-password').value;
        
        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await res.json();
            
            if (res.ok) {
                showNotification('Login com Sucesso', `Bem-vindo de volta, ${data.username}!`, 'success');
                document.getElementById('login-password').value = '';
                handleLoginSuccess(data.username);
            } else {
                showNotification('Erro de Login', data.error || 'Erro inesperado.', 'error');
            }
        } catch (err) {
            showNotification('Erro de Conexão', 'Erro ao falar com o servidor.', 'error');
        }
    });

    // REGISTER
    document.getElementById('register-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('register-username').value;
        const password = document.getElementById('register-password').value;
        const recovery_answer = document.getElementById('register-recovery').value;
        
        try {
            const res = await fetch('/api/auth/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password, recovery_answer })
            });
            const data = await res.json();
            
            if (res.ok) {
                showNotification('Cadastro Efetuado', 'Sua conta foi criada e ativada!', 'success');
                document.getElementById('register-username').value = '';
                document.getElementById('register-password').value = '';
                document.getElementById('register-recovery').value = '';
                handleLoginSuccess(data.username);
            } else {
                showNotification('Erro de Cadastro', data.error || 'Erro ao criar conta.', 'error');
            }
        } catch (err) {
            showNotification('Erro de Rede', 'Erro na tentativa de cadastro.', 'error');
        }
    });

    // FORGOT
    document.getElementById('forgot-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('forgot-username').value;
        const recovery_answer = document.getElementById('forgot-recovery').value;
        const new_password = document.getElementById('forgot-new-password').value;
        
        try {
            const res = await fetch('/api/auth/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, recovery_answer, new_password })
            });
            const data = await res.json();
            
            if (res.ok) {
                showNotification('Senha Redefinida', 'Sua nova senha foi gravada com sucesso!', 'success');
                document.getElementById('forgot-username').value = '';
                document.getElementById('forgot-recovery').value = '';
                document.getElementById('forgot-new-password').value = '';
                switchAuthView('login');
            } else {
                showNotification('Falha no Reset', data.error || 'Verifique as respostas.', 'error');
            }
        } catch (err) {
            showNotification('Erro de Conexão', 'Não foi possível falar com o servidor.', 'error');
        }
    });
}

async function handleLogout() {
    try {
        const res = await fetch('/api/auth/logout', { method: 'POST' });
        if (res.ok) {
            showNotification('Logout Efetuado', 'Conexão encerrada com sucesso.', 'success');
            showLoginScreen();
        }
    } catch (e) {
        showNotification('Erro ao sair', 'Erro na tentativa de logout.', 'error');
    }
}

// ==========================================================================
// MODAL DIALOGS CONTROLS (Overlay & Backdrops)
// ==========================================================================

function setupModalListeners() {
    // Open expense modal
    document.getElementById('btn-open-add-expense').addEventListener('click', () => {
        openModal('modal-add-expense');
        // Set date default value to today
        document.getElementById('add-expense-date').value = formatDateString(new Date());
    });
    
    // Open income modal
    document.getElementById('btn-open-add-income').addEventListener('click', () => {
        openModal('modal-add-income');
        document.getElementById('add-income-date').value = formatDateString(new Date());
    });
    
    // Close button events
    document.querySelectorAll('.btn-close-expense').forEach(btn => {
        btn.addEventListener('click', () => closeModal('modal-add-expense'));
    });
    
    document.querySelectorAll('.btn-close-income').forEach(btn => {
        btn.addEventListener('click', () => closeModal('modal-add-income'));
    });
    
    document.getElementById('btn-close-details').addEventListener('click', () => closeModal('modal-view-details'));
    document.getElementById('btn-confirm-close-details').addEventListener('click', () => closeModal('modal-view-details'));
    
    // Edit transaction modal close events
    const btnCloseEdit = document.getElementById('btn-close-edit');
    if (btnCloseEdit) btnCloseEdit.addEventListener('click', () => closeModal('modal-edit-transaction'));
    const btnCancelEdit = document.getElementById('btn-cancel-edit');
    if (btnCancelEdit) btnCancelEdit.addEventListener('click', () => closeModal('modal-edit-transaction'));

    // Open loan modal
    const btnOpenAddLoan = document.getElementById('btn-open-add-loan');
    if (btnOpenAddLoan) {
        btnOpenAddLoan.addEventListener('click', () => {
            openModal('modal-add-loan');
            document.getElementById('add-loan-date').value = formatDateString(new Date());
        });
    }

    // Close loan modals
    const btnCloseAddLoan = document.getElementById('btn-close-add-loan');
    if (btnCloseAddLoan) btnCloseAddLoan.addEventListener('click', () => closeModal('modal-add-loan'));
    const btnCancelAddLoan = document.getElementById('btn-cancel-add-loan');
    if (btnCancelAddLoan) btnCancelAddLoan.addEventListener('click', () => closeModal('modal-add-loan'));

    const btnCloseEditLoan = document.getElementById('btn-close-edit-loan');
    if (btnCloseEditLoan) btnCloseEditLoan.addEventListener('click', () => closeModal('modal-edit-loan'));
    const btnCancelEditLoan = document.getElementById('btn-cancel-edit-loan');
    if (btnCancelEditLoan) btnCancelEditLoan.addEventListener('click', () => closeModal('modal-edit-loan'));

    // Mobile Quick Action Bottom Sheet (+) triggers
    const mobileQuickBtn = document.getElementById('mobile-quick-action-btn');
    if (mobileQuickBtn) {
        mobileQuickBtn.addEventListener('click', () => {
            openModal('modal-quick-actions');
        });
    }

    const btnCloseQuick = document.getElementById('btn-close-quick-actions');
    if (btnCloseQuick) {
        btnCloseQuick.addEventListener('click', () => closeModal('modal-quick-actions'));
    }

    const quickBtnAddExpense = document.getElementById('quick-btn-add-expense');
    if (quickBtnAddExpense) {
        quickBtnAddExpense.addEventListener('click', () => {
            closeModal('modal-quick-actions');
            openModal('modal-add-expense');
            document.getElementById('add-expense-date').value = formatDateString(new Date());
        });
    }

    const quickBtnAddIncome = document.getElementById('quick-btn-add-income');
    if (quickBtnAddIncome) {
        quickBtnAddIncome.addEventListener('click', () => {
            closeModal('modal-quick-actions');
            openModal('modal-add-income');
            document.getElementById('add-income-date').value = formatDateString(new Date());
        });
    }

    const quickBtnAddLoan = document.getElementById('quick-btn-add-loan');
    if (quickBtnAddLoan) {
        quickBtnAddLoan.addEventListener('click', () => {
            closeModal('modal-quick-actions');
            openModal('modal-add-loan');
            document.getElementById('add-loan-date').value = formatDateString(new Date());
        });
    }

    // Close modal on backdrop overlay clicks
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                closeModal(overlay.id);
            }
        });
    });
    
    // Close modal on ESC key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            document.querySelectorAll('.modal-overlay:not(.hidden)').forEach(modal => {
                closeModal(modal.id);
            });
        }
    });
}

function openModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.classList.remove('hidden');
}

function closeModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.classList.add('hidden');
}

// ==========================================================================
// PERIOD AND DATE RANGE PICKER (Dashboard Header Calendar Button)
// ==========================================================================

function setupFilterListeners() {
    const picker = document.getElementById('dashboard-period-picker');
    const toggleBtn = document.getElementById('btn-toggle-period-picker');
    
    // Toggle date picker panel
    toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        picker.classList.toggle('hidden');
    });
    
    // Prevent closing when clicking inside popover panel
    picker.addEventListener('click', (e) => e.stopPropagation());
    
    // Close picker when clicking anywhere else
    document.addEventListener('click', () => picker.classList.add('hidden'));
    
    // Cancel filter clicked
    document.getElementById('btn-cancel-dash-filter').addEventListener('click', () => {
        // Reset picker inputs to active state values
        document.getElementById('dash-start-date').value = STATE.startDate;
        document.getElementById('dash-end-date').value = STATE.endDate;
        picker.classList.add('hidden');
    });
    
    // Apply filter clicked
    document.getElementById('btn-apply-dash-filter').addEventListener('click', () => {
        const startVal = document.getElementById('dash-start-date').value;
        const endVal = document.getElementById('dash-end-date').value;
        
        if (!startVal || !endVal) {
            showNotification('Datas Necessárias', 'Escolha a data inicial e a data final.', 'error');
            return;
        }
        
        const dateStart = new Date(startVal);
        const dateEnd = new Date(endVal);
        
        // Calculate day range inclusive
        const diffTime = dateEnd - dateStart;
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
        
        // Validation Rules: Range between 1 day and 1 year (365 days)
        if (diffDays < 1) {
            showNotification('Período Inválido', 'A data final deve ser igual ou posterior à data inicial.', 'error');
            return;
        }
        
        if (diffDays > 365) {
            showNotification('Período Muito Grande', 'O período de visualização máximo permitido é de 1 ano (365 dias).', 'error');
            return;
        }
        
        // Validation passes
        STATE.startDate = startVal;
        STATE.endDate = endVal;
        
        updatePeriodDisplay();
        picker.classList.add('hidden');
        loadDashboardData();
    });

    // Spreadsheet filter input listeners
    const spreadsheetFilters = [
        'filter-expense-desc',
        'filter-expense-start-date',
        'filter-expense-end-date',
        'filter-expense-category',
        'filter-expense-payment',
        'filter-expense-min-amount',
        'filter-expense-max-amount'
    ];
    
    spreadsheetFilters.forEach(id => {
        const input = document.getElementById(id);
        if (input) {
            input.addEventListener('input', loadSpreadsheetData);
        }
    });

    // Show More Expenses Button Listener
    const btnShowMoreExpenses = document.getElementById('btn-show-more-expenses');
    if (btnShowMoreExpenses) {
        btnShowMoreExpenses.addEventListener('click', () => {
            if (STATE.expensesExpanded || STATE.allExpenses.length <= 3) {
                showNotification('Sem Mais Despesas', 'Não há mais despesas para mostrar.', 'error');
            } else {
                STATE.expensesExpanded = true;
                renderSpreadsheetTables();
            }
        });
    }

    // Show More Incomes Button Listener
    const btnShowMoreIncomes = document.getElementById('btn-show-more-incomes');
    if (btnShowMoreIncomes) {
        btnShowMoreIncomes.addEventListener('click', () => {
            if (STATE.incomesExpanded || STATE.allIncomes.length <= 3) {
                showNotification('Sem Mais Receitas', 'Não há mais receitas para mostrar.', 'error');
            } else {
                STATE.incomesExpanded = true;
                renderSpreadsheetTables();
            }
        });
    }

    // Mobile Filters Collapsible Toggle
    const btnToggleFilterMobile = document.getElementById('btn-toggle-filters-mobile');
    const filtersGridInputs = document.querySelector('.filters-grid-inputs');
    const iconFilterChevron = document.getElementById('icon-filter-chevron');

    if (btnToggleFilterMobile && filtersGridInputs) {
        btnToggleFilterMobile.addEventListener('click', () => {
            filtersGridInputs.classList.toggle('mobile-collapsed');
            const isCollapsed = filtersGridInputs.classList.contains('mobile-collapsed');
            if (iconFilterChevron) {
                iconFilterChevron.setAttribute('data-lucide', isCollapsed ? 'chevron-down' : 'chevron-up');
                lucide.createIcons();
            }
        });
    }
}

// ==========================================================================
// TRANSACTIONS INGESTION & SUBMIT VALIDATIONS
// ==========================================================================

function setupTransactionListeners() {
    // Add Expense Recurrence Form Elements
    const checkRecurring = document.getElementById('add-expense-recurring');
    const panelOptions = document.getElementById('add-recurrence-options');
    const containerInstall = document.getElementById('add-installments-container');
    const radioInstallments = document.querySelector('input[name="add-recurrence-type"][value="installments"]');
    
    checkRecurring.addEventListener('change', () => {
        if (checkRecurring.checked) {
            panelOptions.classList.remove('hidden');
        } else {
            panelOptions.classList.add('hidden');
        }
    });
    
    document.querySelectorAll('input[name="add-recurrence-type"]').forEach(radio => {
        radio.addEventListener('change', () => {
            if (radioInstallments.checked) {
                containerInstall.classList.remove('hidden');
            } else {
                containerInstall.classList.add('hidden');
            }
        });
    });

    // Edit Transaction Recurrence Form Elements
    const checkEditRecurring = document.getElementById('edit-trans-recurring');
    const panelEditOptions = document.getElementById('edit-recurrence-options');
    const containerEditInstall = document.getElementById('edit-installments-container');
    const radioEditInstallments = document.querySelector('input[name="edit-recurrence-type"][value="installments"]');
    
    if (checkEditRecurring) {
        checkEditRecurring.addEventListener('change', () => {
            if (checkEditRecurring.checked) {
                panelEditOptions.classList.remove('hidden');
            } else {
                panelEditOptions.classList.add('hidden');
            }
        });
    }

    document.querySelectorAll('input[name="edit-recurrence-type"]').forEach(radio => {
        radio.addEventListener('change', () => {
            if (radioEditInstallments && radioEditInstallments.checked) {
                containerEditInstall.classList.remove('hidden');
            } else {
                containerEditInstall.classList.add('hidden');
            }
        });
    });

    // ADD EXPENSE FORM SUBMIT
    document.getElementById('add-expense-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const description = document.getElementById('add-expense-desc').value.trim();
        const amount = document.getElementById('add-expense-amount').value;
        const date = document.getElementById('add-expense-date').value;
        const category = document.getElementById('add-expense-category').value;
        const payment_method = document.getElementById('add-expense-payment').value;
        const is_recurring = checkRecurring.checked;
        
        if (!description) {
            showNotification('Campo Faltando', 'Por favor, preencha o campo de Descrição.', 'error');
            return;
        }
        if (!amount || parseFloat(amount) <= 0) {
            showNotification('Campo Faltando', 'O campo de Valor é obrigatório e deve ser positivo.', 'error');
            return;
        }
        if (!date) {
            showNotification('Campo Faltando', 'Por favor, selecione a Data da despesa.', 'error');
            return;
        }
        if (!category) {
            showNotification('Campo Faltando', 'Por favor, selecione um Tipo de Categoria.', 'error');
            return;
        }
        if (!payment_method) {
            showNotification('Campo Faltando', 'Por favor, escolha uma Forma de Pagamento.', 'error');
            return;
        }
        
        let installments_total = 1;
        if (is_recurring) {
            const type = document.querySelector('input[name="add-recurrence-type"]:checked').value;
            if (type === 'installments') {
                installments_total = parseInt(document.getElementById('add-expense-installments').value) || 2;
            } else {
                installments_total = 0;
            }
        }
        
        try {
            const res = await fetch('/api/transactions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    type: 'expense',
                    description,
                    amount,
                    date,
                    category,
                    payment_method,
                    is_recurring,
                    installments_total
                })
            });
            const data = await res.json();
            
            if (res.ok) {
                showNotification('Despesa Cadastrada', `${description} cadastrada com sucesso!`, 'success');
                
                // Red glow highlight for expense for 5 seconds
                STATE.highlightedExpenseId = data.transaction.id;
                setTimeout(() => {
                    STATE.highlightedExpenseId = null;
                    const highlightedRow = document.querySelector('.new-row-glow');
                    if (highlightedRow) highlightedRow.classList.remove('new-row-glow');
                }, 5000);
                
                document.getElementById('add-expense-form').reset();
                checkRecurring.checked = false;
                panelOptions.classList.add('hidden');
                containerInstall.classList.add('hidden');
                closeModal('modal-add-expense');
                
                if (STATE.currentTab === 'dashboard') {
                    loadDashboardData();
                } else {
                    loadSpreadsheetData();
                }
            } else {
                showNotification('Erro de Ingestão', data.error || 'Erro ao registrar.', 'error');
            }
        } catch (err) {
            showNotification('Erro de Conexão', 'Erro de rede ao cadastrar despesa.', 'error');
        }
    });

    // ADD INCOME FORM SUBMIT
    document.getElementById('add-income-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const description = document.getElementById('add-income-desc').value.trim();
        const amount = document.getElementById('add-income-amount').value;
        const date = document.getElementById('add-income-date').value;
        
        if (!description) {
            showNotification('Campo Faltando', 'Por favor, digite a descrição da entrada.', 'error');
            return;
        }
        if (!amount || parseFloat(amount) <= 0) {
            showNotification('Campo Faltando', 'O valor deve ser um número positivo.', 'error');
            return;
        }
        if (!date) {
            showNotification('Campo Faltando', 'Selecione a data do lançamento.', 'error');
            return;
        }
        
        try {
            const res = await fetch('/api/transactions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    type: 'income',
                    description,
                    amount,
                    date,
                    category: 'Saldo',
                    payment_method: 'Pix'
                })
            });
            const data = await res.json();
            
            if (res.ok) {
                showNotification('Receita Gravada', `${description} cadastrada com sucesso!`, 'success');
                
                // Green glow highlight for income for 5 seconds
                STATE.highlightedIncomeId = data.transaction.id;
                setTimeout(() => {
                    STATE.highlightedIncomeId = null;
                    const highlightedRow = document.querySelector('.new-row-glow-green');
                    if (highlightedRow) highlightedRow.classList.remove('new-row-glow-green');
                }, 5000);
                
                document.getElementById('add-income-form').reset();
                closeModal('modal-add-income');
                
                if (STATE.currentTab === 'dashboard') {
                    loadDashboardData();
                } else {
                    loadSpreadsheetData();
                }
            } else {
                showNotification('Erro de Registro', data.error || 'Erro ao adicionar.', 'error');
            }
        } catch (err) {
            showNotification('Erro de Conexão', 'Erro ao salvar lançamento de receita.', 'error');
        }
    });

    // EDIT TRANSACTION FORM SUBMIT
    const editForm = document.getElementById('edit-transaction-form');
    if (editForm) {
        editForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const id = document.getElementById('edit-trans-id').value;
            const description = document.getElementById('edit-trans-desc').value.trim();
            const amount = document.getElementById('edit-trans-amount').value;
            const date = document.getElementById('edit-trans-date').value;
            const category = document.getElementById('edit-trans-category').value;
            const payment_method = document.getElementById('edit-trans-payment').value;
            const is_recurring = document.getElementById('edit-trans-recurring').checked;
            
            // STRICT VALIDATION: DO NOT ALLOW ANY FIELD TO BE PASSED EMPTY
            if (!description) {
                showNotification('Campo Obrigatório', 'A Descrição não pode ser enviada em branco.', 'error');
                return;
            }
            if (!amount || parseFloat(amount) <= 0) {
                showNotification('Campo Obrigatório', 'O Valor deve ser um número positivo e não pode ser vazio.', 'error');
                return;
            }
            if (!date) {
                showNotification('Campo Obrigatório', 'A Data do lançamento é obrigatória.', 'error');
                return;
            }
            if (!category) {
                showNotification('Campo Obrigatório', 'A Categoria é obrigatória.', 'error');
                return;
            }
            if (!payment_method) {
                showNotification('Campo Obrigatório', 'A Forma de Pagamento é obrigatória.', 'error');
                return;
            }

            let installments_total = 1;
            if (is_recurring) {
                const typeRadio = document.querySelector('input[name="edit-recurrence-type"]:checked');
                if (typeRadio && typeRadio.value === 'installments') {
                    installments_total = parseInt(document.getElementById('edit-trans-installments').value) || 2;
                } else {
                    installments_total = 0;
                }
            }

            try {
                const res = await fetch(`/api/transactions/${id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        description,
                        amount,
                        date,
                        category,
                        payment_method,
                        is_recurring,
                        installments_total
                    })
                });
                const data = await res.json();

                if (res.ok) {
                    showNotification('Lançamento Atualizado', 'Sua transação foi salva com sucesso!', 'success');
                    closeModal('modal-edit-transaction');
                    
                    if (STATE.currentTab === 'dashboard') {
                        loadDashboardData();
                    } else {
                        loadSpreadsheetData();
                    }
                } else {
                    showNotification('Erro na Edição', data.error || 'Erro ao atualizar.', 'error');
                }
            } catch (err) {
                showNotification('Erro de Conexão', 'Não foi possível se comunicar com o servidor.', 'error');
            }
        });
    }
}

// Open Edit Modal Helper
function openEditModal(id, description, type, category, amount, payment, date, recurrence, created_at) {
    document.getElementById('edit-trans-id').value = id;
    document.getElementById('edit-trans-type').value = type;
    document.getElementById('edit-trans-desc').value = description;
    document.getElementById('edit-trans-amount').value = amount;
    document.getElementById('edit-trans-date').value = date;
    document.getElementById('edit-trans-category').value = category || (type === 'income' ? 'Saldo' : 'Outros');
    document.getElementById('edit-trans-payment').value = payment || 'Pix';

    const checkEditRec = document.getElementById('edit-trans-recurring');
    const panelEditOptions = document.getElementById('edit-recurrence-options');
    const containerEditInstall = document.getElementById('edit-installments-container');

    const isRec = recurrence && recurrence !== '-' && recurrence !== 'Não';
    checkEditRec.checked = isRec;
    if (isRec) {
        panelEditOptions.classList.remove('hidden');
        if (recurrence.includes('Parc.')) {
            document.querySelector('input[name="edit-recurrence-type"][value="installments"]').checked = true;
            containerEditInstall.classList.remove('hidden');
        } else {
            document.querySelector('input[name="edit-recurrence-type"][value="continuous"]').checked = true;
            containerEditInstall.classList.add('hidden');
        }
    } else {
        panelEditOptions.classList.add('hidden');
        containerEditInstall.classList.add('hidden');
    }

    const editHeaderIcon = document.getElementById('edit-header-icon');
    const editModalTitle = document.getElementById('edit-modal-title');
    if (type === 'income') {
        if (editHeaderIcon) {
            editHeaderIcon.className = 'modal-icon income-bg';
            editHeaderIcon.innerHTML = '<i data-lucide="arrow-up-right"></i>';
        }
        if (editModalTitle) editModalTitle.textContent = 'Editar Receita';
    } else {
        if (editHeaderIcon) {
            editHeaderIcon.className = 'modal-icon expense-bg';
            editHeaderIcon.innerHTML = '<i data-lucide="arrow-down-left"></i>';
        }
        if (editModalTitle) editModalTitle.textContent = 'Editar Despesa';
    }

    openModal('modal-edit-transaction');
    lucide.createIcons();
}

// Spreadsheet row details viewer
function viewDetails(t_id, description, type, category, amount, payment, date, recurrence, created_at) {
    document.getElementById('detail-desc').textContent = description;
    document.getElementById('detail-type').textContent = type === 'income' ? 'Receita' : 'Despesa';
    document.getElementById('detail-category').textContent = category;
    document.getElementById('detail-amount').textContent = formatCurrency(amount);
    document.getElementById('detail-payment').textContent = payment;
    document.getElementById('detail-date').textContent = formatDatePt(date);
    document.getElementById('detail-recurrence').textContent = recurrence || 'Não';
    
    // Format timestamp created_at beautifully if available
    let creationStr = 'Não gravado';
    if (created_at) {
        // created_at usually comes as YYYY-MM-DD HH:MM:SS
        const [cDate, cTime] = created_at.split(' ');
        creationStr = `${formatDatePt(cDate)} às ${cTime || '00:00:00'}`;
    }
    document.getElementById('detail-created-at').textContent = creationStr;
    
    // Adjust detail card icon theme color depending on type
    const headerIcon = document.getElementById('detail-header-icon');
    if (type === 'income') {
        headerIcon.className = 'modal-icon income-bg';
        headerIcon.innerHTML = '<i data-lucide="arrow-up-right"></i>';
    } else {
        headerIcon.className = 'modal-icon expense-bg';
        headerIcon.innerHTML = '<i data-lucide="arrow-down-left"></i>';
    }
    
    openModal('modal-view-details');
    lucide.createIcons();
}

async function deleteTransaction(t_id) {
    if (!confirm('Deseja realmente excluir este lançamento? Se for recorrente, isso removerá todas as parcelas futuras.')) {
        return;
    }
    
    try {
        const res = await fetch(`/api/transactions/${t_id}`, { method: 'DELETE' });
        const data = await res.json();
        
        if (res.ok) {
            showNotification('Lançamento Excluído', 'O lançamento foi removido do banco.', 'success');
            if (STATE.currentTab === 'dashboard') {
                loadDashboardData();
            } else {
                loadSpreadsheetData();
            }
        } else {
            showNotification('Erro ao Excluir', data.error || 'Ocorreu um erro.', 'error');
        }
    } catch (e) {
        showNotification('Erro de Conexão', 'Erro ao excluir lançamento.', 'error');
    }
}

// ==========================================================================
// DASHBOARD DATA FETCH AND STATS CALCULATOR
// ==========================================================================

async function loadDashboardData() {
    const params = new URLSearchParams({
        start_date: STATE.startDate,
        end_date: STATE.endDate
    });
    
    try {
        const statsRes = await fetch(`/api/dashboard/summary?${params.toString()}`);
        const stats = await statsRes.json();
        
        if (statsRes.ok) {
            updateKPIs(stats);
            renderCharts(stats);
        } else {
            showNotification('Erro de Estatísticas', 'Falha ao processar resumo financeiro.', 'error');
        }
    } catch (err) {
        console.error("Dashboard calculation load error: ", err);
    }
}

function updateKPIs(stats) {
    const balEl = document.getElementById('kpi-balance');
    const incEl = document.getElementById('kpi-income');
    const expEl = document.getElementById('kpi-expense');
    
    balEl.textContent = formatCurrency(stats.available_balance);
    incEl.textContent = formatCurrency(stats.monthly_income);
    expEl.textContent = formatCurrency(stats.monthly_expense);
    
    const activeLoansCountEl = document.getElementById('kpi-active-loans-count');
    const activeLoansTotalEl = document.getElementById('kpi-active-loans-total');
    
    if (activeLoansCountEl) activeLoansCountEl.textContent = stats.active_loans_count !== undefined ? stats.active_loans_count : 0;
    if (activeLoansTotalEl) activeLoansTotalEl.textContent = formatCurrency(stats.active_loans_total !== undefined ? stats.active_loans_total : 0.0);
    
    if (stats.available_balance < 0) {
        balEl.style.color = 'var(--color-expense)';
    } else {
        balEl.style.color = '';
    }
}

// ==========================================================================
// SPREADSHEET TABLE LOADING & QUERY FILTER
// ==========================================================================

async function loadSpreadsheetData() {
    const sDate = document.getElementById('filter-expense-start-date').value;
    const eDate = document.getElementById('filter-expense-end-date').value;
    const desc = document.getElementById('filter-expense-desc').value.trim();
    const category = document.getElementById('filter-expense-category').value;
    const payment = document.getElementById('filter-expense-payment').value;
    const minAmt = document.getElementById('filter-expense-min-amount').value;
    const maxAmt = document.getElementById('filter-expense-max-amount').value;
    
    const params = new URLSearchParams();
    if (sDate) params.append('start_date', sDate);
    if (eDate) params.append('end_date', eDate);
    if (desc) params.append('description', desc);
    if (category) params.append('category', category);
    if (payment) params.append('payment_method', payment);
    if (minAmt) params.append('min_amount', minAmt);
    if (maxAmt) params.append('max_amount', maxAmt);
    
    params.append('type', 'all');
    
    try {
        const res = await fetch(`/api/transactions?${params.toString()}`);
        const list = await res.json();
        
        if (res.ok) {
            STATE.allExpenses = list.filter(t => t.type === 'expense');
            STATE.allIncomes = list.filter(t => t.type === 'income');
            renderSpreadsheetTables();
        } else {
            showNotification('Erro de Tabela', 'Falha ao buscar lançamentos na planilha.', 'error');
        }
    } catch (err) {
        console.error("Spreadsheet Query error: ", err);
    }
}

function renderSpreadsheetTables() {
    renderExpensesTable();
    renderIncomesTable();
    lucide.createIcons();
}

function renderExpensesTable() {
    const tbody = document.getElementById('spreadsheet-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';
    
    if (STATE.allExpenses.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="empty-state">Nenhuma despesa correspondente encontrada.</td>
            </tr>
        `;
        return;
    }

    const visibleList = STATE.expensesExpanded ? STATE.allExpenses : STATE.allExpenses.slice(0, 3);
    
    visibleList.forEach(t => {
        const tr = document.createElement('tr');
        
        if (STATE.highlightedExpenseId && t.id === STATE.highlightedExpenseId) {
            tr.className = 'new-row-glow';
        }
        
        const formattedAmount = `- ${formatCurrency(t.amount)}`;
        const recText = t.is_recurring ? (t.installment_info || 'Sim') : '-';
        
        const escDesc = escapeHtml(t.description);
        const escCat = escapeHtml(t.category);
        const escPayment = escapeHtml(t.payment_method);
        const escRecText = escapeHtml(recText);
        const escCreated = escapeHtml(t.created_at || '');
        
        tr.innerHTML = `
            <td class="font-medium">${escDesc}</td>
            <td>${formatDatePt(t.date)}</td>
            <td><span class="badge badge-category">${escCat}</span></td>
            <td class="color-expense font-medium">${formattedAmount}</td>
            <td>${escPayment}</td>
            <td>
                <div class="table-actions">
                    <button class="action-row-btn btn-view" title="Visualizar Detalhes" onclick="viewDetails(${t.id}, '${escDesc}', '${t.type}', '${escCat}', ${t.amount}, '${escPayment}', '${t.date}', '${escRecText}', '${escCreated}')">
                        <i data-lucide="eye"></i>
                    </button>
                    <button class="action-row-btn btn-edit" title="Editar Despesa" onclick="openEditModal(${t.id}, '${escDesc}', '${t.type}', '${escCat}', ${t.amount}, '${escPayment}', '${t.date}', '${escRecText}', '${escCreated}')">
                        <i data-lucide="edit-3"></i>
                    </button>
                    <button class="action-row-btn btn-delete" title="Excluir Despesa" onclick="deleteTransaction(${t.id})">
                        <i data-lucide="trash-2"></i>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function renderIncomesTable() {
    const tbody = document.getElementById('income-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';
    
    if (STATE.allIncomes.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="empty-state">Nenhum lançamento de receita encontrado.</td>
            </tr>
        `;
        return;
    }

    const visibleList = STATE.incomesExpanded ? STATE.allIncomes : STATE.allIncomes.slice(0, 3);
    
    visibleList.forEach(t => {
        const tr = document.createElement('tr');
        
        if (STATE.highlightedIncomeId && t.id === STATE.highlightedIncomeId) {
            tr.className = 'new-row-glow-green';
        }
        
        const formattedAmount = `+ ${formatCurrency(t.amount)}`;
        const recText = t.is_recurring ? (t.installment_info || 'Sim') : '-';
        
        const escDesc = escapeHtml(t.description);
        const escCat = escapeHtml(t.category);
        const escPayment = escapeHtml(t.payment_method);
        const escRecText = escapeHtml(recText);
        const escCreated = escapeHtml(t.created_at || '');
        
        tr.innerHTML = `
            <td class="font-medium">${escDesc}</td>
            <td>${formatDatePt(t.date)}</td>
            <td><span class="badge badge-income">${escCat}</span></td>
            <td class="color-income font-medium">${formattedAmount}</td>
            <td>${escPayment}</td>
            <td>
                <div class="table-actions">
                    <button class="action-row-btn btn-view" title="Visualizar Detalhes" onclick="viewDetails(${t.id}, '${escDesc}', '${t.type}', '${escCat}', ${t.amount}, '${escPayment}', '${t.date}', '${escRecText}', '${escCreated}')">
                        <i data-lucide="eye"></i>
                    </button>
                    <button class="action-row-btn btn-edit" title="Editar Receita" onclick="openEditModal(${t.id}, '${escDesc}', '${t.type}', '${escCat}', ${t.amount}, '${escPayment}', '${t.date}', '${escRecText}', '${escCreated}')">
                        <i data-lucide="edit-3"></i>
                    </button>
                    <button class="action-row-btn btn-delete" title="Excluir Receita" onclick="deleteTransaction(${t.id})">
                        <i data-lucide="trash-2"></i>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

// ==========================================================================
// CHARTJS CHARTS RENDERING (Dashboard charts)
// ==========================================================================

function renderCharts(stats) {
    const accentColor = getThemeAccentColor();
    const textColor = getThemeTextColor();
    const mutedColor = getThemeMutedColor();
    
    const gridColor = STATE.theme === 'dark' 
        ? 'rgba(255, 255, 255, 0.05)' 
        : 'rgba(0, 0, 0, 0.05)';

    // --- CHART 1: MONTHLY COMPARISON ---
    if (STATE.charts.comparison) {
        STATE.charts.comparison.destroy();
    }
    
    const ctxComp = document.getElementById('chart-monthly-comparison').getContext('2d');
    STATE.charts.comparison = new Chart(ctxComp, {
        type: 'bar',
        data: {
            labels: stats.history_6m.labels,
            datasets: [
                {
                    label: 'Receitas (R$)',
                    data: stats.history_6m.incomes,
                    backgroundColor: '#10b981',
                    borderRadius: 6,
                    borderWidth: 0
                },
                {
                    label: 'Despesas (R$)',
                    data: stats.history_6m.expenses,
                    backgroundColor: '#ef4444',
                    borderRadius: 6,
                    borderWidth: 0
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    labels: { color: textColor, font: { family: 'Outfit', size: 12 } }
                },
                tooltip: { titleFont: { family: 'Outfit' }, bodyFont: { family: 'Outfit' } }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: mutedColor, font: { family: 'Outfit' } }
                },
                y: {
                    grid: { color: gridColor },
                    ticks: { color: mutedColor, font: { family: 'Outfit' } }
                }
            }
        }
    });

    // --- CHART 2: CATEGORY LEAKAGE ---
    if (STATE.charts.leakage) {
        STATE.charts.leakage.destroy();
    }
    
    const categories = Object.keys(stats.category_data);
    const categoryAmounts = Object.values(stats.category_data);
    const ctxLeak = document.getElementById('chart-category-leakage').getContext('2d');
    
    if (categories.length === 0) {
        STATE.charts.leakage = new Chart(ctxLeak, {
            type: 'doughnut',
            data: {
                labels: ['Nenhum gasto registrado'],
                datasets: [{
                    data: [100],
                    backgroundColor: [STATE.theme === 'dark' ? '#1e293b' : '#d1d5db'],
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { color: mutedColor, font: { family: 'Outfit' } }
                    }
                }
            }
        });
    } else {
        const categoryPalette = [
            '#db2777', // Pink/Rose
            '#6366f1', // Indigo
            '#f59e0b', // Amber
            '#10b981', // Emerald
            '#3b82f6', // Blue
            '#8b5cf6', // Purple
            '#ec4899', // Magenta
            '#6b7280'  // Gray
        ];
        
        STATE.charts.leakage = new Chart(ctxLeak, {
            type: 'doughnut',
            data: {
                labels: categories,
                datasets: [{
                    data: categoryAmounts,
                    backgroundColor: categoryPalette.slice(0, categories.length),
                    borderColor: STATE.theme === 'dark' ? '#1e293b' : '#ffffff',
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { color: textColor, font: { family: 'Outfit', size: 12 } }
                    },
                    tooltip: {
                        callbacks: {
                            label: function(context) {
                                return ` ${context.label}: ${formatCurrency(context.raw)}`;
                            }
                        }
                    }
                },
                cutout: '65%'
            }
        });
    }

    // --- CHART 3: WEEKLY EXPENSES ---
    if (STATE.charts.weekly) {
        STATE.charts.weekly.destroy();
    }
    
    const ctxWeek = document.getElementById('chart-weekly-expenses').getContext('2d');
    STATE.charts.weekly = new Chart(ctxWeek, {
        type: 'line',
        data: {
            labels: ['Quadrante 1', 'Quadrante 2', 'Quadrante 3', 'Quadrante 4'],
            datasets: [{
                label: 'Fluxo no Período (R$)',
                data: stats.weekly_expenses,
                borderColor: accentColor,
                backgroundColor: STATE.theme === 'dark' ? 'rgba(99, 102, 241, 0.1)' : 'rgba(79, 70, 229, 0.05)',
                borderWidth: 3,
                tension: 0.3,
                fill: true,
                pointBackgroundColor: accentColor,
                pointBorderColor: STATE.theme === 'dark' ? '#1e293b' : '#ffffff',
                pointHoverRadius: 7
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { titleFont: { family: 'Outfit' }, bodyFont: { family: 'Outfit' } }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: mutedColor, font: { family: 'Outfit' } }
                },
                y: {
                    grid: { color: gridColor },
                    ticks: { color: mutedColor, font: { family: 'Outfit' } }
                }
            }
        }
    });
}

// ==========================================================================
// FORMATTING UTILITIES
// ==========================================================================

function formatCurrency(val) {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);
}

function formatDatePt(dateStr) {
    if (!dateStr) return '-';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// ==========================================================================
// LOANS & DEBTS MANAGEMENT
// ==========================================================================

function setupLoanListeners() {
    // ADD LOAN FORM SUBMIT
    const addLoanForm = document.getElementById('add-loan-form');
    if (addLoanForm) {
        addLoanForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const description = document.getElementById('add-loan-desc').value.trim();
            const total_amount = document.getElementById('add-loan-amount').value;
            const due_date = document.getElementById('add-loan-date').value;
            const installments_total = document.getElementById('add-loan-installments').value;
            const installments_paid = document.getElementById('add-loan-paid').value;
            
            if (!description || !total_amount || !due_date || !installments_total) {
                showNotification('Campo Faltando', 'Por favor, preencha todos os campos obrigatórios.', 'error');
                return;
            }
            
            try {
                const res = await fetch('/api/loans', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        description,
                        total_amount,
                        due_date,
                        installments_total,
                        installments_paid
                    })
                });
                const data = await res.json();
                
                if (res.ok) {
                    showNotification('Empréstimo Gravado', `${description} cadastrado com sucesso!`, 'success');
                    addLoanForm.reset();
                    closeModal('modal-add-loan');
                    
                    if (STATE.currentTab === 'dashboard') {
                        loadDashboardData();
                    } else if (STATE.currentTab === 'emprestimos') {
                        loadLoansData();
                    }
                } else {
                    showNotification('Erro ao Cadastrar', data.error || 'Erro ao salvar empréstimo.', 'error');
                }
            } catch (err) {
                showNotification('Erro de Conexão', 'Erro ao salvar empréstimo/dívida.', 'error');
            }
        });
    }

    // EDIT LOAN FORM SUBMIT
    const editLoanForm = document.getElementById('edit-loan-form');
    if (editLoanForm) {
        editLoanForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const id = document.getElementById('edit-loan-id').value;
            const description = document.getElementById('edit-loan-desc').value.trim();
            const total_amount = document.getElementById('edit-loan-amount').value;
            const due_date = document.getElementById('edit-loan-date').value;
            const installments_total = document.getElementById('edit-loan-installments').value;
            const installments_paid = document.getElementById('edit-loan-paid').value;
            const status = document.getElementById('edit-loan-status').value;
            
            if (!description || !total_amount || !due_date || !installments_total || installments_paid === '') {
                showNotification('Campo Faltando', 'Todos os campos são obrigatórios.', 'error');
                return;
            }
            
            try {
                const res = await fetch(`/api/loans/${id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        description,
                        total_amount,
                        due_date,
                        installments_total,
                        installments_paid,
                        status
                    })
                });
                const data = await res.json();
                
                if (res.ok) {
                    showNotification('Dívida Atualizada', 'As alterações foram salvas com sucesso!', 'success');
                    closeModal('modal-edit-loan');
                    
                    if (STATE.currentTab === 'dashboard') {
                        loadDashboardData();
                    } else if (STATE.currentTab === 'emprestimos') {
                        loadLoansData();
                    }
                } else {
                    showNotification('Erro ao Editar', data.error || 'Erro ao salvar alterações.', 'error');
                }
            } catch (err) {
                showNotification('Erro de Conexão', 'Não foi possível se comunicar com o servidor.', 'error');
            }
        });
    }
}

async function loadLoansData() {
    try {
        const res = await fetch('/api/loans');
        const list = await res.json();
        
        if (res.ok) {
            STATE.allLoans = list;
            renderLoansTable();
        } else {
            showNotification('Erro de Tabela', 'Falha ao buscar empréstimos/dívidas.', 'error');
        }
    } catch (err) {
        console.error("Loans Query error: ", err);
    }
}

function renderLoansTable() {
    const tbody = document.getElementById('loans-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';
    
    if (STATE.allLoans.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="empty-state">Nenhum empréstimo ou dívida cadastrada.</td>
            </tr>
        `;
        return;
    }
    
    STATE.allLoans.forEach(loan => {
        const tr = document.createElement('tr');
        
        const escDesc = escapeHtml(loan.description);
        const escDate = escapeHtml(loan.due_date);
        const installmentsText = `${loan.installments_paid} / ${loan.installments_total}`;
        const formattedAmount = formatCurrency(loan.total_amount);
        
        const statusBadge = loan.status === 'paid' 
            ? `<span class="badge badge-income">Quitada</span>` 
            : `<span class="badge badge-warning">Ativa</span>`;
            
        // Check if fully paid to disable "Pay" action
        const isPaid = loan.installments_paid >= loan.installments_total || loan.status === 'paid';
        const payBtnDisabled = isPaid ? 'disabled style="opacity: 0.3; cursor: not-allowed;"' : '';
        
        tr.innerHTML = `
            <td class="font-medium">${escDesc}</td>
            <td>${formatDatePt(escDate)}</td>
            <td class="font-medium">${installmentsText}</td>
            <td class="color-expense font-medium">${formattedAmount}</td>
            <td>${statusBadge}</td>
            <td>
                <div class="table-actions">
                    <button class="action-row-btn btn-view" title="Pagar Parcela" ${payBtnDisabled} onclick="payLoanInstallment(${loan.id})">
                        <i data-lucide="check-circle-2"></i>
                    </button>
                    <button class="action-row-btn btn-edit" title="Editar Dívida" onclick="openEditLoanModal(${loan.id}, '${escDesc}', ${loan.total_amount}, '${escDate}', ${loan.installments_total}, ${loan.installments_paid}, '${loan.status}')">
                        <i data-lucide="edit-3"></i>
                    </button>
                    <button class="action-row-btn btn-delete" title="Excluir Dívida" onclick="deleteLoan(${loan.id})">
                        <i data-lucide="trash-2"></i>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
    
    lucide.createIcons();
}

async function payLoanInstallment(id) {
    try {
        const res = await fetch(`/api/loans/${id}/pay`, { method: 'POST' });
        const data = await res.json();
        
        if (res.ok) {
            showNotification('Parcela Paga', data.success, 'success');
            if (STATE.currentTab === 'dashboard') {
                loadDashboardData();
            } else if (STATE.currentTab === 'emprestimos') {
                loadLoansData();
            }
        } else {
            showNotification('Erro ao Pagar', data.error || 'Erro ao computar parcela.', 'error');
        }
    } catch (e) {
        showNotification('Erro de Conexão', 'Erro de rede ao pagar parcela.', 'error');
    }
}

async function deleteLoan(id) {
    if (!confirm('Deseja realmente excluir este empréstimo/dívida? Esta ação não pode ser desfeita.')) {
        return;
    }
    
    try {
        const res = await fetch(`/api/loans/${id}`, { method: 'DELETE' });
        const data = await res.json();
        
        if (res.ok) {
            showNotification('Dívida Excluída', 'O registro foi removido com sucesso.', 'success');
            if (STATE.currentTab === 'dashboard') {
                loadDashboardData();
            } else if (STATE.currentTab === 'emprestimos') {
                loadLoansData();
            }
        } else {
            showNotification('Erro ao Excluir', data.error || 'Erro ao remover registro.', 'error');
        }
    } catch (e) {
        showNotification('Erro de Conexão', 'Erro de rede ao excluir registro.', 'error');
    }
}

function openEditLoanModal(id, description, amount, date, installments_total, installments_paid, status) {
    document.getElementById('edit-loan-id').value = id;
    document.getElementById('edit-loan-desc').value = description;
    document.getElementById('edit-loan-amount').value = amount;
    document.getElementById('edit-loan-date').value = date;
    document.getElementById('edit-loan-installments').value = installments_total;
    document.getElementById('edit-loan-paid').value = installments_paid;
    document.getElementById('edit-loan-status').value = status;
    
    openModal('modal-edit-loan');
}
